import { NextRequest, NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const dynamic = "force-dynamic";

const COOKIE = "hexagonal_session";

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function reply(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}

export async function GET(req: NextRequest) {
  try {
    const token = req.cookies.get(COOKIE)?.value;
    if (!token) return reply({ error: "Unauthorized" }, 401);

    const { env } = getCloudflareContext();
    const DB = (env as any).DB;
    if (!DB) return reply({ error: "Database unavailable" }, 503);

    const tokenHash = await sha256Hex(token);
    const now = Math.floor(Date.now() / 1000);
    const session = await DB.prepare(
      "SELECT email FROM sessions WHERE token_hash = ? AND expires_at >= ? LIMIT 1"
    ).bind(tokenHash, now).first() as { email: string } | null;

    if (!session) return reply({ error: "Unauthorized" }, 401);

    // This table stores only per-user bot preferences/status, never API credentials.
    await DB.prepare(`
      CREATE TABLE IF NOT EXISTS bot_settings (
        email TEXT PRIMARY KEY,
        enabled INTEGER NOT NULL DEFAULT 0,
        mode TEXT NOT NULL DEFAULT 'demo',
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `).run();

    await DB.prepare(
      "INSERT OR IGNORE INTO bot_settings (email, enabled, mode) VALUES (?, 0, 'demo')"
    ).bind(session.email).run();

    const settings = await DB.prepare(
      "SELECT enabled, mode, updated_at FROM bot_settings WHERE email = ? LIMIT 1"
    ).bind(session.email).first() as { enabled: number; mode: string; updated_at: string } | null;

    const secrets = {
      futuresApiKey: Boolean((env as any).BINANCE_FUTURES_API_KEY),
      futuresApiSecret: Boolean((env as any).BINANCE_FUTURES_API_SECRET),
      spotApiKey: Boolean((env as any).BINANCE_SPOT_API_KEY),
      spotApiSecret: Boolean((env as any).BINANCE_SPOT_API_SECRET),
    };

    return reply({
      success: true,
      environment: "HYPERLIQUID_PAPER",
      executionEnabled: false,
      automationConfigured: true,
      settings: settings ?? { enabled: 0, mode: "demo", updated_at: null },
      credentials: {
        futuresConfigured: secrets.futuresApiKey && secrets.futuresApiSecret,
        spotConfigured: secrets.spotApiKey && secrets.spotApiSecret,
      },
      notice: "Paper-only Hyperliquid engine. A 15-minute Cron Trigger is configured in the repository; confirm the latest Worker deployment and Cron Trigger in Cloudflare. No live orders can be placed or sent.",
    });
  } catch (error) {
    console.error("BOT STATUS ERROR", error instanceof Error ? error.message : "unknown");
    return reply({ error: "Unable to load bot status" }, 500);
  }
}
