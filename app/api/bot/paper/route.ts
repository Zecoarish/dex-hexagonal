import { NextRequest, NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const dynamic = "force-dynamic";
const COOKIE = "hexagonal_session";
const START_BALANCE = 10_000;

async function hash(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store, max-age=0" } });
}
async function account(req: NextRequest) {
  const token = req.cookies.get(COOKIE)?.value;
  if (!token) return null;
  const { env } = getCloudflareContext();
  const DB = (env as any).DB;
  if (!DB) throw new Error("Database unavailable");
  const row = await DB.prepare("SELECT email FROM sessions WHERE token_hash = ? AND expires_at >= ? LIMIT 1")
    .bind(await hash(token), Math.floor(Date.now() / 1000)).first() as { email: string } | null;
  return row ? { DB, email: row.email } : null;
}
async function schema(DB: any) {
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
      stop_price REAL NOT NULL, take_price REAL NOT NULL,
      opened_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'OPEN',
      exit_price REAL, realized_pnl REAL
    )`),
    DB.prepare(`CREATE TABLE IF NOT EXISTS bot_paper_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL,
      event TEXT NOT NULL, symbol TEXT, detail TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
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
  await DB.prepare("UPDATE bot_paper_positions SET margin = (qty * entry_price) / CASE WHEN leverage > 0 THEN leverage ELSE 50 END WHERE margin = 0").run();
}
export async function GET(req: NextRequest) {
  try {
    const user = await account(req);
    if (!user) return json({ error: "Unauthorized" }, 401);
    const { DB, email } = user;
    await schema(DB);
    await DB.prepare("INSERT OR IGNORE INTO bot_settings (email, enabled, mode) VALUES (?, 0, 'paper')").bind(email).run();
    await DB.prepare("INSERT OR IGNORE INTO bot_paper_accounts (email, balance) VALUES (?, ?)").bind(email, START_BALANCE).run();
    const range = req.nextUrl.searchParams.get("range") || "7d";
    const rangeMs: Record<string, number> = { "15m": 15*60*1000, "1h": 60*60*1000, "4h": 4*60*60*1000, "24h": 24*60*60*1000, "3d": 3*24*60*60*1000, "7d": 7*24*60*60*1000 };
    const since = Date.now() - (rangeMs[range] || rangeMs["7d"]);
    const [settings, accountRow, positions, history, events, equityHistory, historyStats] = await Promise.all([
      DB.prepare("SELECT enabled, mode, updated_at FROM bot_settings WHERE email = ?").bind(email).first(),
      DB.prepare("SELECT balance, realized_pnl, updated_at FROM bot_paper_accounts WHERE email = ?").bind(email).first(),
      DB.prepare("SELECT id, symbol, side, qty, entry_price, stop_price, take_price, leverage, margin, opened_at FROM bot_paper_positions WHERE email = ? AND status = 'OPEN' ORDER BY opened_at DESC").bind(email).all(),
      DB.prepare("SELECT id, symbol, side, qty, entry_price, exit_price, leverage, margin, realized_pnl, opened_at, closed_at FROM bot_paper_positions WHERE email = ? AND status = 'CLOSED' ORDER BY opened_at DESC LIMIT 200").bind(email).all(),
      DB.prepare("SELECT event, symbol, detail, created_at FROM bot_paper_events WHERE email = ? ORDER BY id DESC LIMIT 20").bind(email).all(),
      DB.prepare("SELECT ts, balance, equity, realized_pnl FROM bot_paper_equity WHERE email = ? AND ts >= ? ORDER BY ts ASC LIMIT 1200").bind(email, since).all(),
      DB.prepare("SELECT COUNT(*) AS trades, SUM(CASE WHEN realized_pnl > 0 THEN 1 ELSE 0 END) AS wins, SUM(CASE WHEN realized_pnl <= 0 THEN 1 ELSE 0 END) AS losses, COALESCE(SUM(realized_pnl),0) AS realized FROM bot_paper_positions WHERE email = ? AND status = 'CLOSED'").bind(email).first()
    ]);
    return json({ success: true, capital: START_BALANCE, settings, account: accountRow, positions: positions.results || [], tradeHistory: history.results || [], historyStats: historyStats || { trades: 0, wins: 0, losses: 0, realized: 0 }, events: events.results || [], equityHistory: equityHistory.results || [], range, execution: "PAPER_ONLY" });
  } catch (e) {
    console.error("PAPER GET", e instanceof Error ? e.message : "unknown");
    return json({ error: "Unable to load paper account" }, 500);
  }
}
export async function POST(req: NextRequest) {
  try {
    const user = await account(req);
    if (!user) return json({ error: "Unauthorized" }, 401);
    const { DB, email } = user;
    await schema(DB);
    const body = await req.json().catch(() => ({}));
    if (body.action === "close") {
      const positionId = String(body.positionId || "");
      if (!positionId) return json({ error: "Missing positionId" }, 400);
      const position = await DB.prepare("SELECT id, symbol, side, qty, entry_price FROM bot_paper_positions WHERE id = ? AND email = ? AND status = 'OPEN' LIMIT 1").bind(positionId, email).first() as any;
      if (!position) return json({ error: "Open position not found" }, 404);
      const [meta, contexts] = await fetch("https://api.hyperliquid.xyz/info", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "metaAndAssetCtxs" }), signal: AbortSignal.timeout(7000) }).then(async res => { if (!res.ok) throw new Error("Hyperliquid mark price unavailable"); return res.json() as Promise<any>; });
      const index = (meta?.universe || []).findIndex((a: any) => a.name === position.symbol);
      const mark = Number(index >= 0 ? contexts?.[index]?.markPx || contexts?.[index]?.midPx : 0);
      if (!(mark > 0)) return json({ error: "Could not get a valid live mark price; position was not closed" }, 502);
      const qty = Number(position.qty), entry = Number(position.entry_price);
      const pnl = (position.side === "LONG" ? mark - entry : entry - mark) * qty;
      const closedAt = new Date().toISOString();
      const result = await DB.prepare("UPDATE bot_paper_positions SET status = 'CLOSED', exit_price = ?, realized_pnl = ?, closed_at = ? WHERE id = ? AND email = ? AND status = 'OPEN'").bind(mark, pnl, closedAt, positionId, email).run();
      if (result.meta?.changes !== 1) return json({ error: "Position was already closed; refresh the dashboard" }, 409);
      await DB.batch([
        DB.prepare("UPDATE bot_paper_accounts SET balance = balance + ?, realized_pnl = realized_pnl + ?, updated_at = CURRENT_TIMESTAMP WHERE email = ?").bind(pnl, pnl, email),
        DB.prepare("INSERT INTO bot_paper_events (email, event, symbol, detail) VALUES (?, 'MANUAL_CLOSE', ?, ?)").bind(email, position.symbol, `Manually closed at ${mark}; realized PnL ${pnl.toFixed(4)} USDC.`)
      ]);
      return json({ success: true, action: "close", symbol: position.symbol, mark, realizedPnl: pnl, execution: "PAPER_ONLY" });
    }
    if (body.action !== "start" && body.action !== "stop" && body.action !== "reset") {
      return json({ error: "Action must be start, stop, or reset" }, 400);
    }
    if (body.action === "reset") {
      await DB.batch([
        DB.prepare("UPDATE bot_settings SET enabled = 0, mode = 'paper', updated_at = CURRENT_TIMESTAMP WHERE email = ?").bind(email),
        DB.prepare("DELETE FROM bot_paper_positions WHERE email = ?").bind(email),
        DB.prepare("DELETE FROM bot_paper_events WHERE email = ?").bind(email),
        DB.prepare("DELETE FROM bot_paper_equity WHERE email = ?").bind(email),
        DB.prepare("INSERT INTO bot_paper_accounts (email, balance, realized_pnl) VALUES (?, ?, 0) ON CONFLICT(email) DO UPDATE SET balance = excluded.balance, realized_pnl = 0, updated_at = CURRENT_TIMESTAMP").bind(email, START_BALANCE),
        DB.prepare("INSERT INTO bot_paper_events (email, event, detail) VALUES (?, 'RESET', 'Paper account reset to $10,000')").bind(email),
        DB.prepare("INSERT INTO bot_paper_equity (email, ts, balance, equity, realized_pnl) VALUES (?, ?, ?, ?, 0)").bind(email, Date.now(), START_BALANCE, START_BALANCE)
      ]);
    } else {
      const enabled = body.action === "start" ? 1 : 0;
      await DB.batch([
        DB.prepare("INSERT INTO bot_settings (email, enabled, mode) VALUES (?, ?, 'paper') ON CONFLICT(email) DO UPDATE SET enabled = excluded.enabled, mode = 'paper', updated_at = CURRENT_TIMESTAMP").bind(email, enabled),
        DB.prepare("INSERT INTO bot_paper_events (email, event, detail) VALUES (?, ?, ?)").bind(email, enabled ? "START" : "STOP", enabled ? "Paper strategy enabled; scheduler evaluates signals every 15 minutes." : "Paper strategy stopped."),
        ...(enabled ? [DB.prepare("INSERT INTO bot_paper_equity (email, ts, balance, equity, realized_pnl) SELECT email, ?, balance, balance, realized_pnl FROM bot_paper_accounts WHERE email = ?").bind(Date.now(), email)] : [])
      ]);
    }
    return json({ success: true, action: body.action, execution: "PAPER_ONLY" });
  } catch (e) {
    console.error("PAPER POST", e instanceof Error ? e.message : "unknown");
    return json({ error: "Unable to update paper account" }, 500);
  }
}
