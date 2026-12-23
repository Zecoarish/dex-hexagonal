import { NextRequest, NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const dynamic = "force-dynamic";

const COOKIE = "hexagonal_session";
const MARKET_HOSTS = [
  { url: "https://demo-fapi.binance.com", source: "BINANCE_FUTURES_DEMO" },
  { url: "https://testnet.binancefuture.com", source: "BINANCE_FUTURES_DEMO_LEGACY_HOST" },
  { url: "https://fapi.binance.com", source: "BINANCE_FUTURES_PUBLIC_LIVE_READ_ONLY" },
] as const;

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

    let lastFailure = "No Binance market endpoint responded.";
    for (const host of MARKET_HOSTS) {
      try {
        const options = { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000) };
        const [infoRes, tickerRes] = await Promise.all([
          fetch(`${host.url}/fapi/v1/exchangeInfo`, options),
          fetch(`${host.url}/fapi/v1/ticker/24hr`, options),
        ]);
        if (!infoRes.ok || !tickerRes.ok) {
          lastFailure = `${host.source}: exchangeInfo HTTP ${infoRes.status}, ticker HTTP ${tickerRes.status}`;
          continue;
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

        if (markets.length === 0) {
          lastFailure = `${host.source}: no eligible USDT perpetual markets returned`;
          continue;
        }

        return reply({
          success: true,
          source: host.source,
          baseUrl: host.url,
          eligibleUsdtPerpetualCount: markets.length,
          scannedAt: new Date().toISOString(),
          markets: markets.slice(0, 40),
          notice: host.source === "BINANCE_FUTURES_PUBLIC_LIVE_READ_ONLY"
            ? "Fallback market prices are LIVE public data for display only. Paper trading only; no Binance orders are sent."
            : "Demo market data only. This endpoint cannot place orders.",
        });
      } catch (error) {
        lastFailure = `${host.source}: ${error instanceof Error ? error.message : "request failed"}`;
      }
    }

    console.error("BOT MARKET ERROR", lastFailure);
    return reply({ error: "Binance market data unavailable from Demo and fallback endpoints.", detail: lastFailure }, 502);
  } catch (error) {
    console.error("BOT MARKET ERROR", error instanceof Error ? error.message : "unknown");
    return reply({ error: "Unable to load Binance market data." }, 500);
  }
}
