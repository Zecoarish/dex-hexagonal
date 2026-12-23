"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";

type Status = {
  environment: string;
  executionEnabled: boolean;
  automationDeployed: boolean;
  settings: { enabled: number; mode: string; updated_at: string | null };
  credentials: { futuresConfigured: boolean; spotConfigured: boolean };
  notice: string;
};
type Market = {
  symbol: string;
  price: number;
  change24h: number;
  quoteVolume24h: number;
};
type MarketData = {
  source: string;
  eligibleUsdtPerpetualCount: number;
  scannedAt: string;
  markets: Market[];
  notice: string;
};

function State({ ok, children }: { ok: boolean; children: ReactNode }) {
  return <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${ok ? "bg-emerald-400/10 text-emerald-300" : "bg-amber-400/10 text-amber-300"}`}>{children}</span>;
}
const money = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: n < 1 ? 6 : 2 });
const compact = (n: number) => n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });

export default function BotDashboard() {
  const [status, setStatus] = useState<Status | null>(null);
  const [market, setMarket] = useState<MarketData | null>(null);
  const [error, setError] = useState("");
  const [marketError, setMarketError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function loadMarket() {
    setRefreshing(true);
    setMarketError("");
    try {
      const res = await fetch("/api/bot/market", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Market data unavailable");
      setMarket(data as MarketData);
    } catch (err) {
      setMarketError(err instanceof Error ? err.message : "Market request failed");
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    let alive = true;
    Promise.all([
      fetch("/api/bot/status", { cache: "no-store" }).then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not load bot status");
        return data as Status;
      }),
      fetch("/api/bot/market", { cache: "no-store" }).then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Market data unavailable");
        return data as MarketData;
      }),
    ]).then(([s, m]) => {
      if (alive) { setStatus(s); setMarket(m); }
    }).catch((err) => {
      if (alive) setError(err instanceof Error ? err.message : "Request failed");
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  return (
    <main className="mx-auto max-w-5xl p-4 text-white">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">Hexagonal / Automation</p>
          <h1 className="mt-1 text-2xl font-bold">Bot Trading</h1>
          <p className="mt-1 text-sm text-zinc-400">Binance Demo · Separate from your Hexagonal DEX balance</p>
        </div>
        <State ok={true}>DEMO ONLY</State>
      </div>

      {loading && <div className="rounded-xl border border-white/10 bg-[#121820] p-5 text-sm text-zinc-400">Checking secure configuration and Binance Demo market…</div>}
      {error && <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4 text-sm text-red-300">{error}</div>}

      {status && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <section className="rounded-xl border border-white/10 bg-[#121820] p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold">Futures Demo API</h2>
                <State ok={status.credentials.futuresConfigured}>{status.credentials.futuresConfigured ? "Configured" : "Missing"}</State>
              </div>
              <p className="mt-2 text-xs text-zinc-500">Credentials are checked server-side. Values are never sent to this page.</p>
            </section>
            <section className="rounded-xl border border-white/10 bg-[#121820] p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold">Spot Demo API</h2>
                <State ok={status.credentials.spotConfigured}>{status.credentials.spotConfigured ? "Configured" : "Missing"}</State>
              </div>
              <p className="mt-2 text-xs text-zinc-500">Spot credentials are kept separate from Futures.</p>
            </section>
          </div>

          <section className="mt-3 rounded-xl border border-white/10 bg-[#121820] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Execution engine</h2>
              <State ok={false}>Not active</State>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg bg-black/20 p-3"><p className="text-xs text-zinc-500">Virtual capital</p><p className="mt-1 font-mono text-xl">$10,000</p></div>
              <div className="rounded-lg bg-black/20 p-3"><p className="text-xs text-zinc-500">Execution</p><p className="mt-1 text-sm font-semibold">Disabled</p></div>
              <div className="rounded-lg bg-black/20 p-3"><p className="text-xs text-zinc-500">Automation</p><p className="mt-1 text-sm font-semibold">Not deployed</p></div>
            </div>
            <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-xs leading-5 text-amber-200">{status.notice} No orders can be sent in this stage.</p>
          </section>
        </>
      )}

      <section className="mt-3 rounded-xl border border-white/10 bg-[#121820] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Futures Demo market scanner</h2>
            <p className="mt-1 text-xs text-zinc-500">USDT perpetual pairs · Binance Demo market data</p>
          </div>
          <button onClick={loadMarket} disabled={refreshing} className="rounded-lg border border-white/10 px-3 py-2 text-xs hover:bg-white/5 disabled:opacity-50">{refreshing ? "Refreshing…" : "Refresh"}</button>
        </div>
        {marketError && <p className="mt-3 text-sm text-red-300">{marketError}</p>}
        {market && (
          <>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-400">
              <span><b className="text-white">{market.eligibleUsdtPerpetualCount}</b> eligible USDT pairs</span>
              <span>Updated {new Date(market.scannedAt).toLocaleTimeString()}</span>
              <State ok={true}>Connected</State>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[440px] text-sm">
                <thead className="text-[11px] uppercase text-zinc-500">
                  <tr className="border-b border-white/10"><th className="py-2 text-left font-medium">Pair</th><th className="py-2 text-right font-medium">Last price</th><th className="py-2 text-right font-medium">24h</th><th className="py-2 text-right font-medium">Volume (USDT)</th></tr>
                </thead>
                <tbody>
                  {market.markets.map((m) => (
                    <tr key={m.symbol} className="border-b border-white/[0.05]">
                      <td className="py-2.5 font-semibold">{m.symbol}</td>
                      <td className="py-2.5 text-right font-mono">{money(m.price)}</td>
                      <td className={`py-2.5 text-right font-mono ${m.change24h >= 0 ? "text-emerald-400" : "text-red-400"}`}>{m.change24h >= 0 ? "+" : ""}{m.change24h.toFixed(2)}%</td>
                      <td className="py-2.5 text-right font-mono text-zinc-400">{compact(m.quoteVolume24h)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[11px] text-zinc-500">{market.notice} Showing the 40 highest-volume pairs; scanner universe count is shown above.</p>
          </>
        )}
      </section>
    </main>
  );
}
