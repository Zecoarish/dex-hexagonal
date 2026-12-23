import { NextRequest, NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const dynamic = "force-dynamic";
const COOKIE = "hexagonal_session";
const START_BALANCE = 10000;

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function reply(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store, max-age=0" } });
}
async function getUser(req: NextRequest) {
  const token = req.cookies.get(COOKIE)?.value;
  if (!token) return null;
  const { env } = getCloudflareContext();
  const DB = (env as any).DB;
  if (!DB) throw new Error("Database unavailable");
  const row = await DB.prepare(
    "SELECT email FROM sessions WHERE token_hash = ? AND expires_at >= ? LIMIT 1"
  ).bind(await sha256(token), Math.floor(Date.now() / 1000)).first() as { email: string } | null;
  return row ? { DB, email: row.email } : null;
}
async function ensureSchema(DB: any) {
  await DB.prepare(`CREATE TABLE IF NOT EXISTS manual_trading_accounts (
    email TEXT PRIMARY KEY,
    account_json TEXT NOT NULL,
    equity_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`).run();
}
function validAccount(value: any) {
  return value && typeof value === "object" &&
    Number.isFinite(Number(value.balance)) && Number(value.balance) >= 0 &&
    Array.isArray(value.positions) && Array.isArray(value.history) &&
    value.positions.length <= 200 && value.history.length <= 1000;
}
export async function GET(req: NextRequest) {
  try {
    const user = await getUser(req);
    if (!user) return reply({ error: "Unauthorized" }, 401);
    await ensureSchema(user.DB);
    const row = await user.DB.prepare(
      "SELECT account_json, equity_json, updated_at FROM manual_trading_accounts WHERE email = ? LIMIT 1"
    ).bind(user.email).first() as { account_json: string; equity_json: string; updated_at: string } | null;
    if (!row) return reply({ success: true, exists: false });
    return reply({
      success: true, exists: true,
      account: JSON.parse(row.account_json),
      equityHistory: JSON.parse(row.equity_json || "[]"),
      updatedAt: row.updated_at
    });
  } catch (error) {
    console.error("MANUAL ACCOUNT GET", error);
    return reply({ error: "Unable to load manual trading account" }, 500);
  }
}
export async function POST(req: NextRequest) {
  try {
    const user = await getUser(req);
    if (!user) return reply({ error: "Unauthorized" }, 401);
    await ensureSchema(user.DB);
    const body = await req.json().catch(() => null);
    if (!validAccount(body?.account)) return reply({ error: "Invalid account data" }, 400);
    const equity = Array.isArray(body.equityHistory) ? body.equityHistory.slice(-10000) : [];
    await user.DB.prepare(`
      INSERT INTO manual_trading_accounts (email, account_json, equity_json, updated_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(email) DO UPDATE SET
        account_json = excluded.account_json,
        equity_json = excluded.equity_json,
        updated_at = CURRENT_TIMESTAMP
    `).bind(user.email, JSON.stringify(body.account), JSON.stringify(equity)).run();
    return reply({ success: true, savedAt: new Date().toISOString() });
  } catch (error) {
    console.error("MANUAL ACCOUNT SAVE", error);
    return reply({ error: "Unable to save manual trading account" }, 500);
  }
}
