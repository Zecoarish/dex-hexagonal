type Env = { DB: any };
const HL_INFO = "https://api.hyperliquid.xyz/info";
const MAX_OPEN = 20;
const MAX_LEVERAGE = 50;
const MAX_TOTAL_MARGIN_FRACTION = 0.08;
const STOP_FRACTION = 0.015;
function adaptiveRisk(fast: number, slow: number, priorFast: number, atr: number) {
  const safeAtr = Math.max(atr, Math.abs(fast) * 0.0005);
  const separation = Math.abs(fast - slow) / safeAtr;
  const momentum = Math.abs(fast - priorFast) / safeAtr;
  const score = Math.min(100, separation * 28 + momentum * 45);
  if (score >= 65) return { score, leverage: MAX_LEVERAGE, marginFraction: 0.015, riskFraction: 0.004 };
  if (score >= 45) return { score, leverage: 30, marginFraction: 0.01, riskFraction: 0.003 };
  if (score >= 28) return { score, leverage: 15, marginFraction: 0.006, riskFraction: 0.002 };
  if (score >= 16) return { score, leverage: 5, marginFraction: 0.003, riskFraction: 0.001 };
  return { score, leverage: 0, marginFraction: 0, riskFraction: 0 };
}
const TRAILING_ATR_MULTIPLIER = 1.5;
const TRAIL_ACTIVATION_ATR = 1.5;
const TOP_MARKETS = 120;
const LOCK_MS = 12 * 60 * 1000;

async function hlInfo(body: Record<string, unknown>) {
  const res = await fetch(HL_INFO, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`Hyperliquid info API HTTP ${res.status}`);
  return res.json();
}
function ema(values: number[], period: number) {
  const k = 2 / (period + 1);
  return values.reduce((prev, value, i) => i === 0 ? value : value * k + prev * (1 - k), values[0]);
}
function uid() { return crypto.randomUUID(); }

async function ensureSchema(DB: any) {
  await DB.batch([
    DB.prepare(`CREATE TABLE IF NOT EXISTS bot_settings (
      email TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0,
      mode TEXT NOT NULL DEFAULT 'paper', updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`),
    DB.prepare(`CREATE TABLE IF NOT EXISTS bot_paper_accounts (
      email TEXT PRIMARY KEY, balance REAL NOT NULL DEFAULT 10000,
      realized_pnl REAL NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`),
    DB.prepare(`CREATE TABLE IF NOT EXISTS bot_paper_positions (
      id TEXT PRIMARY KEY, email TEXT NOT NULL, symbol TEXT NOT NULL,
      side TEXT NOT NULL, qty REAL NOT NULL, entry_price REAL NOT NULL,
      stop_price REAL NOT NULL, take_price REAL NOT NULL, opened_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN', exit_price REAL, realized_pnl REAL
    )`),
    DB.prepare(`CREATE TABLE IF NOT EXISTS bot_paper_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL,
      event TEXT NOT NULL, symbol TEXT, detail TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`),
    DB.prepare(`CREATE TABLE IF NOT EXISTS bot_cron_lock (
      id INTEGER PRIMARY KEY CHECK (id = 1), owner TEXT NOT NULL, locked_until INTEGER NOT NULL
    )`),
    DB.prepare(`CREATE TABLE IF NOT EXISTS bot_paper_equity (
      id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL,
      ts INTEGER NOT NULL, balance REAL NOT NULL, equity REAL NOT NULL,
      realized_pnl REAL NOT NULL
    )`),
  ]);
  for (const column of ['leverage REAL NOT NULL DEFAULT 50', 'margin REAL NOT NULL DEFAULT 0', 'closed_at TEXT']) {
    try { await DB.prepare('ALTER TABLE bot_paper_positions ADD COLUMN ' + column).run(); } catch { /* already exists */ }
  }
  await DB.prepare("UPDATE bot_paper_positions SET margin = (qty * entry_price) / CASE WHEN leverage > 0 THEN leverage ELSE 50 END WHERE margin = 0 AND status = 'OPEN'").run();
}

async function fetchCandles(symbol: string) {
  try {
    const endTime = Date.now();
    const candles = await hlInfo({
      type: "candleSnapshot",
      req: { coin: symbol, interval: "15m", startTime: endTime - 52 * 15 * 60 * 1000, endTime },
    }) as any[];
    if (!Array.isArray(candles) || candles.length < 31) return null;
    // Exclude the still-forming candle so signals only use closed 15m candles.
    const closes = candles.slice(0, -1).map((c: any) => Number(c.c));
    if (closes.length < 30 || closes.some((v: number) => !Number.isFinite(v) || v <= 0)) return null;
    return closes;
  } catch {
    return null;
  }
}

export async function runPaperCycle(env: Env) {
  const DB = env.DB;
  if (!DB) throw new Error("D1 binding DB is unavailable");
  await ensureSchema(DB);

  // A lease prevents overlapping Cron invocations from opening duplicate positions.
  const owner = uid();
  const now = Date.now();
  await DB.prepare("INSERT OR IGNORE INTO bot_cron_lock (id, owner, locked_until) VALUES (1, '', 0)").run();
  const lock = await DB.prepare(
    "UPDATE bot_cron_lock SET owner = ?, locked_until = ? WHERE id = 1 AND locked_until < ?"
  ).bind(owner, now + LOCK_MS, now).run();
  if (!lock.meta || lock.meta.changes !== 1) {
    console.log("PAPER BOT: skipped overlapping scheduled run");
    return { skipped: true, reason: "LOCKED" };
  }

  try {
    const enabled = await DB.prepare(
      "SELECT email FROM bot_settings WHERE enabled = 1 AND mode = 'paper'"
    ).all();
    const users = (enabled.results || []) as { email: string }[];
    if (!users.length) return { users: 0, processed: 0 };

    const payload = await hlInfo({ type: "metaAndAssetCtxs" }) as [any, any[]];
    const universe = payload?.[0]?.universe;
    const contexts = payload?.[1];
    if (!Array.isArray(universe) || !Array.isArray(contexts) || universe.length !== contexts.length) {
      throw new Error("Unexpected Hyperliquid market-data format");
    }
    const markets = universe
      .map((asset: any, index: number) => ({
        symbol: String(asset.name || ""),
        lastPrice: Number(contexts[index]?.markPx || contexts[index]?.midPx || contexts[index]?.oraclePx),
        quoteVolume: Number(contexts[index]?.dayNtlVlm || 0),
      }))
      .filter((ticker: any) => ticker.symbol && Number.isFinite(ticker.lastPrice) && ticker.lastPrice > 0)
      .sort((a: any, b: any) => b.quoteVolume - a.quoteVolume)
      .slice(0, TOP_MARKETS);

    // Fetch each market's 15m candles once per cycle, not once per user.
    const candlesBySymbol = new Map<string, number[]>();
    for (let i = 0; i < markets.length; i += 5) {
      const batch = markets.slice(i, i + 5);
      const results = await Promise.all(batch.map((t: any) => fetchCandles(t.symbol)));
      batch.forEach((t: any, index: number) => {
        const closes = results[index];
        if (closes) candlesBySymbol.set(t.symbol, closes);
      });
    }

    let processed = 0;
    for (const user of users) {
      await DB.prepare("INSERT OR IGNORE INTO bot_paper_accounts (email, balance) VALUES (?, 10000)").bind(user.email).run();
      const account = await DB.prepare(
        "SELECT balance FROM bot_paper_accounts WHERE email = ?"
      ).bind(user.email).first() as { balance: number } | null;
      if (!account) continue;

      const open = await DB.prepare(
        "SELECT id, symbol, side, qty, entry_price, stop_price, take_price FROM bot_paper_positions WHERE email = ? AND status = 'OPEN'"
      ).bind(user.email).all();
      const openBySymbol = new Map((open.results || []).map((p: any) => [p.symbol, p]));

      for (const ticker of markets) {
        const symbol = ticker.symbol;
        const closes = candlesBySymbol.get(symbol);
        if (!closes) continue;
        const price = Number(ticker.lastPrice);
        if (!Number.isFinite(price) || price <= 0) continue;

        const fast = ema(closes.slice(-20), 9);
        const slow = ema(closes.slice(-21), 21);
        const priorFast = ema(closes.slice(-21, -1), 9);
        const priorSlow = ema(closes.slice(-22, -1), 21);
        const crossedUp = priorFast <= priorSlow && fast > slow;
        const crossedDown = priorFast >= priorSlow && fast < slow;
        const current = openBySymbol.get(symbol) as any;

        // Close-to-close ATR proxy; only closed 15m candles are used.
        const changes = closes.slice(-15).slice(1).map((v, i) => Math.abs(v - closes.slice(-15)[i]));
        const atr = changes.length ? changes.reduce((sum, v) => sum + v, 0) / changes.length : price * 0.01;

        if (current) {
          const isLong = current.side === "LONG";
          const favorableMove = isLong ? price - current.entry_price : current.entry_price - price;
          let stopPrice = Number(current.stop_price);
          // Activate a volatility-adjusted trailing stop only after the trade has moved in profit.
          if (favorableMove >= atr * TRAIL_ACTIVATION_ATR) {
            const candidate = isLong
              ? price - atr * TRAILING_ATR_MULTIPLIER
              : price + atr * TRAILING_ATR_MULTIPLIER;
            stopPrice = isLong ? Math.max(stopPrice, candidate) : Math.min(stopPrice, candidate);
            if (stopPrice !== Number(current.stop_price)) {
              await DB.prepare("UPDATE bot_paper_positions SET stop_price = ? WHERE id = ? AND status = 'OPEN'")
                .bind(stopPrice, current.id).run();
              current.stop_price = stopPrice;
            }
          }
          const hitStop = isLong ? price <= stopPrice : price >= stopPrice;
          const momentumExit = isLong ? crossedDown : crossedUp;
          if (hitStop || momentumExit) {
            const pnl = isLong
              ? (price - current.entry_price) * current.qty
              : (current.entry_price - price) * current.qty;
            const reason = hitStop ? "TRAILING_STOP" : "MOMENTUM_EXIT";
            const closed = await DB.prepare(
              "UPDATE bot_paper_positions SET status = 'CLOSED', exit_price = ?, realized_pnl = ?, closed_at = ? WHERE id = ? AND status = 'OPEN'"
            ).bind(price, pnl, new Date().toISOString(), current.id).run();
            if (closed.meta?.changes === 1) {
              await DB.batch([
                DB.prepare("UPDATE bot_paper_accounts SET balance = balance + ?, realized_pnl = realized_pnl + ?, updated_at = CURRENT_TIMESTAMP WHERE email = ?").bind(pnl, pnl, user.email),
                DB.prepare("INSERT INTO bot_paper_events (email, event, symbol, detail) VALUES (?, ?, ?, ?)").bind(
                  user.email, reason, symbol,
                  `Closed at ${price}; PnL ${pnl.toFixed(4)} USDC; ${reason === "TRAILING_STOP" ? "volatility trailing stop" : "15m EMA momentum reversal"}`
                ),
              ]);
              openBySymbol.delete(symbol);
            }
          }
          processed++;
          continue;
        }
        if ((!crossedUp && !crossedDown) || openBySymbol.size >= MAX_OPEN) continue;
        const side = crossedUp ? "LONG" : "SHORT";
        const balance = Number(account.balance);
        const risk = adaptiveRisk(fast, slow, priorFast, atr);
        if (risk.leverage <= 0) {
          await DB.prepare("INSERT INTO bot_paper_events (email, event, symbol, detail) VALUES (?, 'SKIP_WEAK_SETUP', ?, ?)")
            .bind(user.email, symbol, "Setup score " + risk.score.toFixed(1) + "/100; no entry").run();
          continue;
        }
        const marginRow = await DB.prepare("SELECT COALESCE(SUM(margin), 0) AS used_margin FROM bot_paper_positions WHERE email = ? AND status = 'OPEN'")
          .bind(user.email).first() as { used_margin: number } | null;
        const usedMargin = Number(marginRow?.used_margin || 0);
        const marginCap = Math.max(0, balance * MAX_TOTAL_MARGIN_FRACTION - usedMargin);
        const marginAllocation = Math.min(balance * risk.marginFraction, marginCap);
        if (marginAllocation <= 0) continue;
        const notional = Math.min(marginAllocation * risk.leverage, (balance * risk.riskFraction) / STOP_FRACTION, balance * 5);
        const actualMargin = notional / risk.leverage;
        const qty = notional / price;
        if (!(qty > 0) || !Number.isFinite(qty)) continue;
        const stop = side === "LONG" ? price * (1 - STOP_FRACTION) : price * (1 + STOP_FRACTION);
        const target = 0;
        const id = uid();
        await DB.batch([
          DB.prepare("INSERT INTO bot_paper_positions (id, email, symbol, side, qty, entry_price, stop_price, take_price, opened_at, status, leverage, margin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?)")
            .bind(id, user.email, symbol, side, qty, price, stop, target, new Date().toISOString(), risk.leverage, actualMargin),
          DB.prepare("INSERT INTO bot_paper_events (email, event, symbol, detail) VALUES (?, 'OPEN', ?, ?)")
            .bind(user.email, symbol, side + " paper position; adaptive " + risk.leverage + "x leverage; margin $" + actualMargin.toFixed(2) + "; score " + risk.score.toFixed(1) + "/100; stop-risk budget $" + (balance*risk.riskFraction).toFixed(2) + "; entry " + price + "; initial stop " + stop + "; dynamic TP; qty " + qty),
        ]);
        openBySymbol.set(symbol, { id });
        processed++;
      }

      // Persist account equity snapshots for the performance chart (realized balance + open-position PnL).
      const latestOpen = await DB.prepare(
        "SELECT symbol, side, qty, entry_price FROM bot_paper_positions WHERE email = ? AND status = 'OPEN'"
      ).bind(user.email).all();
      const priceBySymbol = new Map(markets.map((m: any) => [m.symbol, m.lastPrice]));
      let unrealized = 0;
      for (const p of (latestOpen.results || []) as any[]) {
        const mark = Number(priceBySymbol.get(p.symbol));
        if (!Number.isFinite(mark) || mark <= 0) continue;
        unrealized += p.side === "LONG"
          ? (mark - Number(p.entry_price)) * Number(p.qty)
          : (Number(p.entry_price) - mark) * Number(p.qty);
      }
      const freshAccount = await DB.prepare(
        "SELECT balance, realized_pnl FROM bot_paper_accounts WHERE email = ?"
      ).bind(user.email).first() as { balance: number; realized_pnl: number } | null;
      if (freshAccount) {
        await DB.prepare(
          "INSERT INTO bot_paper_equity (email, ts, balance, equity, realized_pnl) VALUES (?, ?, ?, ?, ?)"
        ).bind(user.email, Date.now(), freshAccount.balance, freshAccount.balance + unrealized, freshAccount.realized_pnl).run();
      }
    }
    return { users: users.length, processed, scannedPairs: markets.length, candlePairs: candlesBySymbol.size };
  } finally {
    await DB.prepare("UPDATE bot_cron_lock SET owner = '', locked_until = 0 WHERE id = 1 AND owner = ?").bind(owner).run();
  }
}
