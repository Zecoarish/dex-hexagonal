import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type Profile = { chainId?: string; tokenAddress?: string; url?: string; icon?: string; description?: string };
type Pair = {
  chainId?: string; dexId?: string; url?: string; pairAddress?: string;
  baseToken?: { address?: string; name?: string; symbol?: string };
  quoteToken?: { symbol?: string };
  priceUsd?: string; liquidity?: { usd?: number };
  volume?: { h24?: number; h1?: number; m5?: number };
  txns?: { h24?: { buys?: number; sells?: number }; h1?: { buys?: number; sells?: number }; m5?: { buys?: number; sells?: number } };
  priceChange?: { h1?: number; h24?: number };
  fdv?: number; marketCap?: number; pairCreatedAt?: number;
  boosts?: { active?: number };
};

const num = (v: unknown) => Number.isFinite(Number(v)) ? Number(v) : 0;
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

function scorePair(p: Pair) {
  const buys = num(p.txns?.h1?.buys);
  const sells = num(p.txns?.h1?.sells);
  const tx = buys + sells;
  const buyRatio = tx ? buys / tx : 0;
  const liquidity = num(p.liquidity?.usd);
  const vol = num(p.volume?.h1);
  const ageHours = p.pairCreatedAt ? Math.max(0, (Date.now() - p.pairCreatedAt) / 3_600_000) : null;
  let score = 25;
  score += clamp((buyRatio - 0.5) * 70, -20, 20);
  score += clamp(Math.log10(Math.max(1, liquidity)) * 5 - 15, -10, 10);
  score += clamp(Math.log10(Math.max(1, vol / Math.max(1, liquidity))) * 8, -8, 8);
  score += clamp(Math.log10(Math.max(1, tx)) * 4 - 5, -5, 8);
  if (ageHours !== null && ageHours < 1) score -= 8;
  if (liquidity < 5_000) score -= 18;
  if (sells > buys * 1.5) score -= 12;
  return {
    score: Math.round(clamp(score, 0, 100)),
    buyRatio: Math.round(buyRatio * 100),
    txns1h: tx,
    ageHours: ageHours === null ? null : Math.round(ageHours * 10) / 10,
  };
}

export async function GET() {
  try {
    const headers = { "User-Agent": "HEXAGONAL-Degen-Scanner/1.0" };
    const [profilesRes, boostsRes] = await Promise.all([
      fetch("https://api.dexscreener.com/token-profiles/latest/v1", { headers, cache: "no-store", signal: AbortSignal.timeout(9000) }),
      fetch("https://api.dexscreener.com/token-boosts/latest/v1", { headers, cache: "no-store", signal: AbortSignal.timeout(9000) }),
    ]);
    if (!profilesRes.ok) throw new Error(`DEX Screener profiles HTTP ${profilesRes.status}`);
    const profiles = await profilesRes.json() as Profile[];
    const boosts = boostsRes.ok ? await boostsRes.json() as Profile[] : [];
    const solProfiles = (Array.isArray(profiles) ? profiles : []).filter(p => p.chainId === "solana" && p.tokenAddress).slice(0, 30);
    const boostAddresses = new Set((Array.isArray(boosts) ? boosts : []).filter(p => p.chainId === "solana").map(p => p.tokenAddress));
    const addresses = [...new Set(solProfiles.map(p => p.tokenAddress!).filter(Boolean))].slice(0, 30);
    if (!addresses.length) return NextResponse.json({ success: true, source: "DEX Screener", scannedAt: new Date().toISOString(), candidates: [], notice: "No Solana token profiles returned by DEX Screener." }, { headers: { "Cache-Control": "no-store" } });

    const pairRes = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${addresses.join(",")}`, { headers, cache: "no-store", signal: AbortSignal.timeout(12000) });
    if (!pairRes.ok) throw new Error(`DEX Screener token lookup HTTP ${pairRes.status}`);
    const pairs = await pairRes.json() as Pair[];
    const best = new Map<string, Pair>();
    for (const pair of Array.isArray(pairs) ? pairs : []) {
      const address = pair.baseToken?.address;
      if (!address) continue;
      const old = best.get(address);
      if (!old || num(pair.liquidity?.usd) > num(old.liquidity?.usd)) best.set(address, pair);
    }
    const profileByAddress = new Map(solProfiles.map(p => [p.tokenAddress!, p]));
    const candidates = [...best.entries()].map(([address, pair]) => {
      const metrics = scorePair(pair);
      const boosted = boostAddresses.has(address) || num(pair.boosts?.active) > 0;
      const warnings: string[] = [];
      if (num(pair.liquidity?.usd) < 1_000) warnings.push("Very thin liquidity");\n      if (!(num(pair.marketCap) || num(pair.fdv))) warnings.push("Market cap unavailable; excluded from auto-entry");
      if (metrics.ageHours !== null && metrics.ageHours < 1) warnings.push("Very new pool");
      if (metrics.buyRatio < 40) warnings.push("Sell pressure");
      if (boosted) warnings.push("Paid boost visibility");
      return {
        address, name: pair.baseToken?.name || "Unknown", symbol: pair.baseToken?.symbol || "—",
        priceUsd: num(pair.priceUsd), marketCapUsd: num(pair.marketCap) || num(pair.fdv), liquidityUsd: num(pair.liquidity?.usd), volume1h: num(pair.volume?.h1),
        volume24h: num(pair.volume?.h24), change1h: num(pair.priceChange?.h1), change24h: num(pair.priceChange?.h24),
        buys1h: num(pair.txns?.h1?.buys), sells1h: num(pair.txns?.h1?.sells),
        ...metrics, boosted, warnings, pairUrl: pair.url || profileByAddress.get(address)?.url || null,
        dex: pair.dexId || "Solana DEX", profileIcon: profileByAddress.get(address)?.icon || null,
        holderAnalysis: "NOT_ANALYZED",
      };
    }).sort((a, b) => b.score - a.score).slice(0, 25);
    return NextResponse.json({
      success: true, source: "DEX Screener public API", scannedAt: new Date().toISOString(),
      profileCount: solProfiles.length, pairCount: pairs.length, candidates,
      sources: {
        dexScreener: { status: "CONNECTED", note: "Live pair, price, liquidity, volume and transaction data." },
        gmgn: { status: "NEEDS_API_KEY", note: "Wallet labels, holders and cluster analysis are not yet connected." },
        pumpfun: { status: process.env.BITQUERY_CLIENT_ID && process.env.BITQUERY_CLIENT_SECRET ? "BITQUERY_CONFIGURED" : "NEEDS_OAUTH_CREDENTIALS", note: "Pump.fun on-chain launch feed uses Bitquery OAuth; see the dedicated launch-feed panel." }
      },
      notice: "Score is a preliminary market-activity heuristic, not proof of organic volume or safe holders. Paid boosts are shown as a warning, never treated as organic demand."
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("DEGEN SCANNER", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Degen scanner failed" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
