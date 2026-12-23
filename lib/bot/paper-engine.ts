type Env = { DB: any };
const BASE = "https://demo-fapi.binance.com";
const MAX_OPEN = 5;
const RISK_FRACTION = 0.005;
const MAX_NOTIONAL_FRACTION = 0.10;
const STOP_FRACTION = 0.015;
const TARGET_FRACTION = 0.03;

async function json(url: string) {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Binance Demo HTTP ${res.status}`);
  return res.json();
}
function ema(values: number[], period: number) {
  const k = 2 / (period + 1);
  return values.reduce((prev, value, i) => i === 0 ? value : value * k + prev * (1 - k), values[0]);
}
function uid() { return crypto.randomUUID(); }

export async function runPaperCycle(env: Env) {
  const DB = env.DB;
  const enabled = await DB.prepare("SELECT email FROM bot_settings WHERE enabled = 1 AND mode = 'paper'").all();
  const users = (enabled.results || []) as { email: string }[];
  if (!users.length) return { users: 0, processed: 0 };

  const [info, tickers] = await Promise.all([
    json(`${BASE}/fapi/v1/exchangeInfo`) as Promise<any>,
    json(`${BASE}/fapi/v1/ticker/24hr`) as Promise<any[]>
  ]);
  const eligible = new Set((info.symbols || [])
    .filter((s: any) => s.status === "TRADING" && s.quoteAsset === "USDT" && s.contractType === "PERPETUAL")
    .map((s: any) => s.symbol));
  const markets = tickers.filter((t) => eligible.has(t.symbol))
    .sort((a, b) => Number(b.quoteVolume) - Number(a.quoteVolume)).slice(0, 40);

  let processed = 0;
  for (const user of users) {
    await DB.prepare("INSERT OR IGNORE INTO bot_paper_accounts (email, balance) VALUES (?, 10000)").bind(user.email).run();
    const account = await DB.prepare("SELECT balance, realized_pnl FROM bot_paper_accounts WHERE email = ?").bind(user.email).first() as any;
    const open = await DB.prepare("SELECT id, symbol, side, qty, entry_price, stop_price, take_price FROM bot_paper_positions WHERE email = ? AND status = 'OPEN'").bind(user.email).all();
    const openBySymbol = new Map((open.results || []).map((p: any) => [p.symbol, p]));

    for (const ticker of markets) {
      const symbol = ticker.symbol;
      const candles = await json(`${BASE}/fapi/v1/klines?symbol=${symbol}&interval=15m&limit=50`) as any[];
      if (!candles || candles.length < 30) continue;
      const closes = candles.slice(0, -1).map((c: any[]) => Number(c[4]));
      const price = Number(ticker.lastPrice);
      if (!(price > 0) || closes.some((v: number) => !Number.isFinite(v))) continue;
      const fast = ema(closes.slice(-20), 9);
      const slow = ema(closes.slice(-30), 21);
      const priorFast = ema(closes.slice(-21, -1), 9);
      const priorSlow = ema(closes.slice(-31, -1), 21);
      const current = openBySymbol.get(symbol) as any;

      if (current) {
        const hitStop = current.side === "LONG" ? price <= current.stop_price : price >= current.stop_price;
        const hitTarget = current.side === "LONG" ? price >= current.take_price : price <= current.take_price;
        if (hitStop || hitTarget) {
          const pnl = current.side === "LONG"
            ? (price - current.entry_price) * current.qty
            : (current.entry_price - price) * current.qty;
          await DB.batch([
            DB.prepare("UPDATE bot_paper_positions SET status = 'CLOSED', exit_price = ?, realized_pnl = ? WHERE id = ? AND status = 'OPEN'").bind(price, pnl, current.id),
            DB.prepare("UPDATE bot_paper_accounts SET balance = balance + ?, realized_pnl = realized_pnl + ?, updated_at = CURRENT_TIMESTAMP WHERE email = ?").bind(pnl, pnl, user.email),
            DB.prepare("INSERT INTO bot_paper_events (email, event, symbol, detail) VALUES (?, ?, ?, ?)").bind(user.email, hitStop ? "STOP_LOSS" : "TAKE_PROFIT", symbol, `Closed at ${price}; PnL ${pnl.toFixed(4)} USDT`)
          ]);
          openBySymbol.delete(symbol);
        }
        processed++;
        continue;
      }

      const crossedUp = priorFast <= priorSlow && fast > slow;
      const crossedDown = priorFast >= priorSlow && fast < slow;
      if ((!crossedUp && !crossedDown) || openBySymbol.size >= MAX_OPEN) continue;

      const side = crossedUp ? "LONG" : "SHORT";
      const balance = Number(account.balance);
      const riskAmount = balance * RISK_FRACTION;
      const stopDistance = price * STOP_FRACTION;
      const qtyByRisk = riskAmount / stopDistance;
      const qtyByCap = (balance * MAX_NOTIONAL_FRACTION) / price;
      const qty = Math.min(qtyByRisk, qtyByCap);
      if (!(qty > 0) || !Number.isFinite(qty)) continue;
      const stop = side === "LONG" ? price * (1 - STOP_FRACTION) : price * (1 + STOP_FRACTION);
      const target = side === "LONG" ? price * (1 + TARGET_FRACTION) : price * (1 - TARGET_FRACTION);
      const id = uid();
      await DB.batch([
        DB.prepare("INSERT INTO bot_paper_positions (id, email, symbol, side, qty, entry_price, stop_price, take_price, opened_at, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN')")
          .bind(id, user.email, symbol, side, qty, price, stop, target, new Date().toISOString()),
        DB.prepare("INSERT INTO bot_paper_events (email, event, symbol, detail) VALUES (?, 'OPEN', ?, ?)")
          .bind(user.email, symbol, `${side} paper position; entry ${price}; stop ${stop}; target ${target}; qty ${qty}`)
      ]);
      openBySymbol.set(symbol, { id });
      processed++;
    }
  }
  return { users: users.length, processed, scannedPairs: markets.length };
}
