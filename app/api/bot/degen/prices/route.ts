import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type Pair = { baseToken?: { address?: string }; priceUsd?: string; liquidity?: { usd?: number }; url?: string };

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const addresses = [...new Set((searchParams.get("addresses") || "").split(",").map(v => v.trim()).filter(v => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v)))].slice(0, 30);
  if (!addresses.length) return NextResponse.json({ prices: {} }, { headers: { "Cache-Control": "no-store" } });
  try {
    const response = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${addresses.join(",")}`, {
      cache: "no-store",
      headers: { "User-Agent": "HEXAGONAL-Degen-Paper/1.0" },
      signal: AbortSignal.timeout(9000),
    });
    if (!response.ok) throw new Error(`DEX Screener HTTP ${response.status}`);
    const pairs = await response.json() as Pair[];
    const best = new Map<string, Pair>();
    for (const pair of Array.isArray(pairs) ? pairs : []) {
      const address = pair.baseToken?.address;
      if (!address || !Number.isFinite(Number(pair.priceUsd)) || Number(pair.priceUsd) <= 0) continue;
      const previous = best.get(address);
      if (!previous || Number(pair.liquidity?.usd || 0) > Number(previous.liquidity?.usd || 0)) best.set(address, pair);
    }
    const prices: Record<string, number> = {};
    for (const [address, pair] of best) prices[address] = Number(pair.priceUsd);
    return NextResponse.json({ prices, updatedAt: new Date().toISOString() }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Price refresh failed" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
