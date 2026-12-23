import { NextRequest, NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const dynamic = "force-dynamic";

const COOKIE = "hexagonal_session";
const HL_INFO = "https://api.hyperliquid.xyz/info";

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
    ).bind(tokenHash, now).first();
    if (!session) return reply({ error: "Unauthorized" }, 401);

    const response = await fetch(HL_INFO, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ type: "metaAndAssetCtxs" }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const detail = `Hyperliquid info API HTTP ${response.status}`;
      console.error("BOT MARKET ERROR", detail);
      return reply({ error: `Hyperliquid market data unavailable. Diagnostic: ${detail}`, detail }, 502);
    }

    const payload = await response.json() as [any, any[]];
    const universe = payload?.[0]?.universe;
    const contexts = payload?.[1];
    if (!Array.isArray(universe) || !Array.isArray(contexts) || universe.length !== contexts.length) {
      return reply({ error: "Hyperliquid returned an unexpected market-data format." }, 502);
    }

    const markets = universe
      .map((asset: any, index: number) => {
        const ctx = contexts[index] || {};
        const price = Number(ctx.markPx || ctx.midPx || ctx.oraclePx);
        const previous = Number(ctx.prevDayPx);
        const volume = Number(ctx.dayNtlVlm);
        return {
          symbol: String(asset.name || ""),
          price,
          change24h: previous > 0 ? ((price - previous) / previous) * 100 : 0,
          quoteVolume24h: Number.isFinite(volume) ? volume : 0,
        };
      })
      .filter((item: any) => item.symbol && Number.isFinite(item.price) && item.price > 0)
      .sort((a: any, b: any) => b.quoteVolume24h - a.quoteVolume24h);

    if (!markets.length) return reply({ error: "Hyperliquid returned no eligible perpetual markets." }, 502);

    return reply({
      success: true,
      source: "HYPERLIQUID_PERPETUAL",
      baseUrl: HL_INFO,
      eligibleUsdtPerpetualCount: markets.length,
      scannedAt: new Date().toISOString(),
      markets: markets.slice(0, 100),
      notice: "Live Hyperliquid perpetual market data (USDC-margined where applicable). Paper trading only; no live orders are sent.",
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "request failed";
    console.error("BOT MARKET ERROR", detail);
    return reply({ error: `Unable to load Hyperliquid market data: ${detail}`, detail }, 502);
  }
}
