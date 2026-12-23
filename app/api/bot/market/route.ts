import { NextRequest, NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const dynamic = "force-dynamic";

const COOKIE = "hexagonal_session";
const FUTURES_DEMO = "https://demo-fapi.binance.com";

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

type ExchangeSymbol = {
  symbol: string;
  status: string;
  quoteAsset: string;
  contractType: string;
};
type Ticker = {
  symbol: string;
  lastPrice: string;
  priceChangePercent: string;
  quoteVolume: string;
};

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

    const [infoRes, tickerRes] = await Promise.all([
      fetch(`${FUTURES_DEMO}/fapi/v1/exchangeInfo`, { headers: { Accept: "application/json" } }),
      fetch(`${FUTURES_DEMO}/fapi/v1/ticker/24hr`, { headers: { Accept: "application/json" } }),
    ]);
    if (!infoRes.ok || !tickerRes.ok) {
      return reply({ error: "Binance Futures Demo market data is temporarily unavailable." }, 502);
    }

    const [info, tickers] = await Promise.all([
      infoRes.json() as Promise<{ symbols: ExchangeSymbol[] }>,
      tickerRes.json() as Promise<Ticker[]>,
    ]);
    const eligible = new Set(
      (info.symbols || [])
        .filter((s) => s.status === "TRADING" && s.quoteAsset === "USDT" && s.contractType === "PERPETUAL")
        .map((s) => s.symbol)
    );
    const markets = (tickers || [])
      .filter((t) => eligible.has(t.symbol))
      .map((t) => ({
        symbol: t.symbol,
        price: Number(t.lastPrice),
        change24h: Number(t.priceChangePercent),
        quoteVolume24h: Number(t.quoteVolume),
      }))
      .filter((t) => Number.isFinite(t.price) && t.price > 0)
      .sort((a, b) => b.quoteVolume24h - a.quoteVolume24h);

    return reply({
      success: true,
      source: "BINANCE_USDM_FUTURES_DEMO",
      baseUrl: FUTURES_DEMO,
      eligibleUsdtPerpetualCount: markets.length,
      scannedAt: new Date().toISOString(),
      markets: markets.slice(0, 40),
      notice: "Market data only. This endpoint cannot place orders.",
    });
  } catch (error) {
    console.error("BOT MARKET ERROR", error instanceof Error ? error.message : "unknown");
    return reply({ error: "Unable to load Binance Demo market data." }, 500);
  }
}
