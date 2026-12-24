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

type OAuthTokenResponse = {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
};

let cachedAccessToken: string | null = null;
let cachedAccessTokenExpiresAt = 0;

async function getBitqueryAccessToken(): Promise<string> {
  const clientId = process.env.BITQUERY_CLIENT_ID;
  const clientSecret = process.env.BITQUERY_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("Missing BITQUERY_CLIENT_ID or BITQUERY_CLIENT_SECRET Cloudflare secrets.");
  }

  // Reuse the token within this Worker isolate; refresh shortly before expiry.
  if (cachedAccessToken && Date.now() < cachedAccessTokenExpiresAt - 60_000) {
    return cachedAccessToken;
  }

  const form = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: clientId,
    client_secret: clientSecret,
    scope: "api"
  });

  const response = await fetch("https://oauth2.bitquery.io/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(15000)
  });

  const raw = await response.text();
  let payload: OAuthTokenResponse;
  try {
    payload = JSON.parse(raw) as OAuthTokenResponse;
  } catch {
    throw new Error(`Bitquery OAuth returned non-JSON response (HTTP ${response.status}).`);
  }

  if (!response.ok || !payload.access_token) {
    const reason = payload.error_description || payload.error || `HTTP ${response.status}`;
    throw new Error(`Bitquery OAuth failed: ${reason}`);
  }

  cachedAccessToken = payload.access_token;
  cachedAccessTokenExpiresAt = Date.now() + Math.max(60, payload.expires_in || 3600) * 1000;
  return cachedAccessToken;
}

export async function GET() {
  const clientId = process.env.BITQUERY_CLIENT_ID;
  const clientSecret = process.env.BITQUERY_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return NextResponse.json({
      connected: false,
      integration: "BITQUERY_OAUTH_CLIENT_CREDENTIALS",
      status: "NEEDS_OAUTH_CREDENTIALS",
      message: "Add BITQUERY_CLIENT_ID and BITQUERY_CLIENT_SECRET as Cloudflare Worker secrets. Do not use the Client Secret as a Bearer token.",
      launches: []
    }, { headers: { "Cache-Control": "no-store" } });
  }

  try {
    const token = await getBitqueryAccessToken();
    const response = await fetch("https://streaming.bitquery.io/graphql", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
      },
      body: JSON.stringify({ query }),
      cache: "no-store",
      signal: AbortSignal.timeout(20000)
    });

    const raw = await response.text();
    let payload: {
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
    try {
      payload = JSON.parse(raw);
    } catch {
      return NextResponse.json({
        connected: false, integration: "BITQUERY_OAUTH_CLIENT_CREDENTIALS", status: "API_ERROR",
        message: `Bitquery returned non-JSON response (HTTP ${response.status}).`,
        launches: []
      }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }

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
      connected: true, integration: "BITQUERY_OAUTH_CLIENT_CREDENTIALS", status: "CONNECTED", source: "Bitquery Solana on-chain index",
      scannedAt: new Date().toISOString(), count: launches.length, launches,
      note: "Creation events identify newly minted tokens and creator wallets. This is not holder-distribution or organic-volume analysis yet."
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    return NextResponse.json({
      connected: false, integration: "BITQUERY_OAUTH_CLIENT_CREDENTIALS", status: "FETCH_ERROR",
      message: error instanceof Error ? error.message : "Bitquery request failed",
      launches: []
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
