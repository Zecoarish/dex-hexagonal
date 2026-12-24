import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const PUMP_PROGRAM = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
const query = `query DegenPumpFunLaunches {
  Solana {
    TokenSupplyUpdates(
      where: {
        Instruction: {
          Program: {
            Address: { is: "${PUMP_PROGRAM}" }
            Method: { in: ["create", "create_v2"] }
          }
        }
      }
    ) {
      Block { Time }
      Transaction { Signer }
      TokenSupplyUpdate {
        Amount
        Currency { Name Symbol MintAddress Uri Decimals }
        PostBalance
      }
    }
  }
}`;

export async function GET() {
  const token = process.env.BITQUERY_API_TOKEN;
  if (!token) {
    return NextResponse.json({
      connected: false,
      status: "NEEDS_API_TOKEN",
      message: "Add BITQUERY_API_TOKEN as a Cloudflare Worker secret to enable Pump.fun on-chain launch data.",
      launches: []
    }, { headers: { "Cache-Control": "no-store" } });
  }

  try {
    const response = await fetch("https://streaming.bitquery.io/graphql", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
      },
      body: JSON.stringify({ query }),
      cache: "no-store",
      signal: AbortSignal.timeout(15000)
    });
    const payload = await response.json() as {
      errors?: Array<{ message?: string }>;
      data?: { Solana?: { TokenSupplyUpdates?: Array<{
        Block?: { Time?: string };
        Transaction?: { Signer?: string };
        TokenSupplyUpdate?: {
          Amount?: string; PostBalance?: string;
          Currency?: { Name?: string; Symbol?: string; MintAddress?: string; Uri?: string; Decimals?: number };
        };
      }> } };
    };
    if (!response.ok || payload.errors?.length) {
      const reason = payload.errors?.map(e => e.message).filter(Boolean).join("; ") || `Bitquery HTTP ${response.status}`;
      return NextResponse.json({ connected: false, status: "API_ERROR", message: reason, launches: [] }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }
    const rows = payload.data?.Solana?.TokenSupplyUpdates || [];
    const seen = new Set<string>();
    const launches = rows.map(row => {
      const c = row.TokenSupplyUpdate?.Currency;
      const mint = c?.MintAddress || "";
      return {
        mint, name: c?.Name || "Unknown", symbol: c?.Symbol || "—",
        creator: row.Transaction?.Signer || null, createdAt: row.Block?.Time || null,
        decimals: c?.Decimals ?? null, metadataUri: c?.Uri || null,
        supply: row.TokenSupplyUpdate?.PostBalance || row.TokenSupplyUpdate?.Amount || null
      };
    }).filter(item => {
      if (!item.mint || seen.has(item.mint)) return false;
      seen.add(item.mint);
      return true;
    }).slice(0, 30);

    return NextResponse.json({
      connected: true, status: "CONNECTED", source: "Bitquery Solana on-chain index",
      scannedAt: new Date().toISOString(), count: launches.length, launches,
      note: "Creation events identify newly minted tokens and creator wallets. This is not holder-distribution or organic-volume analysis yet."
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    return NextResponse.json({
      connected: false, status: "FETCH_ERROR",
      message: error instanceof Error ? error.message : "Bitquery request failed",
      launches: []
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
