"use client";

import { useEffect, useState } from "react";
import StrategyCompetition from "./StrategyCompetition";
import type { ReactNode } from "react";

type Status = {
  environment: string;
  executionEnabled: boolean;
  automationConfigured: boolean;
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
type EquityPoint = { ts:number; balance:number; equity:number; realized_pnl:number };
type PaperData = { capital:number; settings:{enabled:number;mode:string}; account:{balance:number;realized_pnl:number}|null; positions:Array<{id:string;symbol:string;side:string;qty:number;entry_price:number;stop_price:number;take_price:number;leverage:number;margin:number;opened_at:string}>; events:Array<{event:string;symbol:string|null;detail:string|null;created_at:string}>; tradeHistory:Array<{id:string;symbol:string;side:string;qty:number;entry_price:number;exit_price:number|null;leverage:number;margin:number;realized_pnl:number;opened_at:string;closed_at:string|null}>; historyStats:{trades:number;wins:number;losses:number;realized:number}; equityHistory:EquityPoint[]; range:string; };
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
  const [paper, setPaper] = useState<PaperData | null>(null);
  const [paperBusy, setPaperBusy] = useState(false);
  const [equityRange, setEquityRange] = useState("7d");
  const [paperError, setPaperError] = useState("");
  const [error, setError] = useState("");
  const [marketError, setMarketError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function loadPaper(range = equityRange) { const r=await fetch("/api/bot/paper?range="+encodeURIComponent(range),{cache:"no-store"}); const d=await r.json(); if(!r.ok) throw new Error(d.error||"Paper account unavailable"); setPaper(d as PaperData); }
  async function paperAction(action:"start"|"stop"|"reset"|"close", positionId?:string, symbol?:string) { if(action==="reset"&&!window.confirm("Reset paper account to $10,000 and erase history?")) return; if(action==="close"&&!window.confirm(`Close ${symbol||"this position"} at the latest Hyperliquid mark price? This realizes the simulated PnL.`)) return; setPaperBusy(true); setPaperError(""); try { const r=await fetch("/api/bot/paper",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,positionId})}); const d=await r.json(); if(!r.ok) throw new Error(d.error||"Action failed"); await loadPaper(); } catch(e){setPaperError(e instanceof Error?e.message:"Action failed");} finally{setPaperBusy(false);} }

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
      fetch("/api/bot/paper?range=7d", { cache: "no-store" }).then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Paper account unavailable");
        return data as PaperData;
      }),
    ]).then(([s, m, p]) => {
      if (alive) { setStatus(s); setMarket(m); setPaper(p); }
    }).catch((err) => {
      if (alive) setError(err instanceof Error ? err.message : "Request failed");
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  // Refresh Hyperliquid marks and paper positions every 5 seconds for live floating PnL.
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const [mr, pr] = await Promise.all([
          fetch("/api/bot/market", { cache: "no-store" }),
          fetch("/api/bot/paper?range=" + encodeURIComponent(equityRange), { cache: "no-store" })
        ]);
        if (!mr.ok || !pr.ok) return;
        const [md, pd] = await Promise.all([mr.json(), pr.json()]);
        if (alive) { setMarket(md as MarketData); setPaper(pd as PaperData); }
      } catch { /* retain last valid market marks during transient errors */ }
    };
    const timer = window.setInterval(poll, 5000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [equityRange]);

  return (
    <main className="mx-auto max-w-5xl p-4 text-white">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">Hexagonal / Automation</p>
          <h1 className="mt-1 text-2xl font-bold">Bot Trading</h1>
          <p className="mt-1 text-sm text-zinc-400">Hyperliquid market data · Separate from your Hexagonal DEX balance</p>
        </div>
        <State ok={true}>DEMO ONLY</State>
      </div>

      {loading && <div className="rounded-xl border border-white/10 bg-[#171321] p-5 text-sm text-zinc-400">Checking secure configuration and Hyperliquid market…</div>}
      {error && <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4 text-sm text-red-300">{error}</div>}

      <StrategyCompetition />

      {status && (
        <section className="rounded-xl border border-white/10 bg-[#171321] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Paper execution engine</h2>
            <State ok={status.settings.enabled===1}>{status.settings.enabled===1 ? "Paper bot running" : "Paper bot stopped"}</State>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg bg-black/20 p-3"><p className="text-xs text-zinc-500">Execution mode</p><p className="mt-1 text-sm font-semibold">Paper only</p></div>
            <div className="rounded-lg bg-black/20 p-3"><p className="text-xs text-zinc-500">Market data</p><p className="mt-1 text-sm font-semibold">Hyperliquid public API</p></div>
            <div className="rounded-lg bg-black/20 p-3"><p className="text-xs text-zinc-500">Cron configuration</p><p className="mt-1 text-sm font-semibold">{status.automationConfigured ? "Present in repository" : "Missing"}</p></div>
          </div>
          <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-xs leading-5 text-amber-200">{status.notice}</p>
        </section>
      )}

      {paper && <section className="mt-3 rounded-xl border border-white/10 bg-[#171321] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">Paper trading · $10,000</h2><p className="mt-1 text-xs text-zinc-500">Virtual balance only — no live orders.</p></div><State ok={paper.settings.enabled===1}>{paper.settings.enabled===1?"Running":"Stopped"}</State></div>
        {(() => {
          const markBySymbol = new Map((market?.markets || []).map(m => [m.symbol, Number(m.price)]));
          const markedPositions = paper.positions.map(p => {
            const mark = markBySymbol.get(p.symbol);
            const hasLiveMark = Number.isFinite(mark) && Number(mark) > 0;
            const current = hasLiveMark ? Number(mark) : Number(p.entry_price);
            const qty = Number(p.qty), entry = Number(p.entry_price);
            const pnl = (p.side === "LONG" ? current - entry : entry - current) * qty;
            const margin = Number(p.margin) || (entry * qty / (Number(p.leverage) || 50));
            return { ...p, mark: current, pnl, margin, roi: margin > 0 ? pnl / margin * 100 : 0, hasLiveMark };
          });
          const unrealized = markedPositions.reduce((sum,p)=>sum+p.pnl,0);
          const cash = Number(paper.account?.balance ?? 10000);
          const equity = cash + unrealized;
          return <>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-black/20 p-3"><p className="text-xs text-zinc-500">Cash balance</p><p className="font-mono text-xl">${cash.toFixed(2)}</p><p className="mt-1 text-[10px] text-zinc-500">Updates after positions close</p></div>
              <div className="rounded-lg bg-black/20 p-3"><p className="text-xs text-zinc-500">Account equity</p><p className="font-mono text-xl">${equity.toFixed(2)}</p><p className={`mt-1 text-[10px] ${unrealized>=0?"text-emerald-300":"text-red-300"}`}>Floating PnL ${unrealized>=0?"+":""}${unrealized.toFixed(2)}</p></div>
            </div>
            <div className="mt-2 rounded-lg bg-black/20 p-3"><div className="flex justify-between gap-2"><p className="text-xs text-zinc-500">Realized PnL</p><p className={`font-mono text-sm ${(paper.account?.realized_pnl??0)>=0?"text-emerald-300":"text-red-300"}`}>${(paper.account?.realized_pnl??0)>=0?"+":""}${Number(paper.account?.realized_pnl??0).toFixed(2)}</p></div></div>
            <h3 className="mt-4 text-sm font-semibold">Open positions ({markedPositions.length})</h3>
            {markedPositions.length===0?<p className="mt-2 text-xs text-zinc-500">No open positions.</p>:<div className="mt-2 space-y-2">{markedPositions.map(p=><div key={p.id} className="rounded-lg bg-black/20 p-3 text-xs">
              <div className="flex items-center justify-between gap-2"><b>{p.symbol} · {p.side}</b><b className={p.pnl>=0?"text-emerald-300":"text-red-300"}>{p.pnl>=0?"+":""}${p.pnl.toFixed(2)} ({p.roi>=0?"+":""}{p.roi.toFixed(2)}%)</b></div>
              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-zinc-400"><span>Entry: <b className="text-zinc-200">{money(Number(p.entry_price))}</b></span><span>Mark: <b className="text-zinc-200">{money(p.mark)}</b>{!p.hasLiveMark&&" · stale"}</span><span>Qty: <b className="text-zinc-200">{Number(p.qty).toLocaleString("en-US",{maximumFractionDigits:4})}</b></span><span>Notional: <b className="text-zinc-200">${(Number(p.qty)*p.mark).toFixed(2)}</b></span><span>Trailing SL: <b className="text-zinc-200">{money(Number(p.stop_price))}</b></span><span>Margin: <b className="text-zinc-200">${money(Number(p.margin)||0)}</b></span><span>Leverage: <b className="text-zinc-200">{Number(p.leverage)||50}x sim.</b></span></div>
              <div className="mt-3 flex justify-end"><button disabled={paperBusy||!p.hasLiveMark} onClick={()=>paperAction("close",p.id,p.symbol)} className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-[11px] font-semibold text-red-300 disabled:opacity-40">{paperBusy?"Processing…":"Close position"}</button></div>
            </div>)}</div>}
          </>;
        })()}
        <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h3 className="text-sm font-semibold">Profit &amp; equity curve</h3><p className="mt-1 text-[11px] text-zinc-500">Account equity includes unrealized PnL · paper trading only</p></div>
            <div className="flex flex-wrap gap-1">{[["15m","15m"],["1h","1H"],["4h","4H"],["24h","24H"],["3d","3D"],["7d","7D"]].map(([value,label])=><button key={value} onClick={()=>{setEquityRange(value);loadPaper(value).catch(e=>setPaperError(e instanceof Error?e.message:"Chart unavailable"));}} className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold ${equityRange===value?"bg-emerald-400/20 text-emerald-300":"bg-white/5 text-zinc-400"}`}>{label}</button>)}</div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-white/[0.03] p-2"><p className="text-[10px] text-zinc-500">Current equity</p><p className="font-mono text-lg">${(paper.equityHistory?.at(-1)?.equity ?? paper.account?.balance ?? 10000).toFixed(2)}</p></div>
            <div className="rounded-lg bg-white/[0.03] p-2"><p className="text-[10px] text-zinc-500">Realized PnL</p><p className={`font-mono text-lg ${(paper.account?.realized_pnl??0)>=0?"text-emerald-300":"text-red-300"}`}>${(paper.account?.realized_pnl??0).toFixed(2)}</p></div>
          </div>
          {paper.equityHistory?.length>1 ? (() => {
            const pts=paper.equityHistory;
            const vals=pts.map(p=>Number(p.equity));
            const min=Math.min(...vals), max=Math.max(...vals), span=Math.max(max-min,1);
            const coords=pts.map((p,i)=>`${(i/(pts.length-1))*600},${180-((Number(p.equity)-min)/span)*155}`).join(" ");
            const last=pts[pts.length-1];
            const first=pts[0];
            const delta=Number(last.equity)-Number(first.equity);
            return <div className="mt-3"><svg viewBox="0 0 600 200" role="img" aria-label="Paper account equity history chart" className="h-48 w-full overflow-visible"><line x1="0" y1="180" x2="600" y2="180" stroke="currentColor" opacity=".15"/><line x1="0" y1="102" x2="600" y2="102" stroke="currentColor" opacity=".1"/><polyline points={coords} fill="none" stroke={delta>=0?"#34d399":"#f87171"} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><circle cx="600" cy={180-((Number(last.equity)-min)/span)*155} r="4" fill={delta>=0?"#34d399":"#f87171"}/></svg><div className="flex justify-between text-[10px] text-zinc-500"><span>{new Date(first.ts).toLocaleString()}</span><span>{new Date(last.ts).toLocaleString()}</span></div><p className={`mt-2 text-xs font-semibold ${delta>=0?"text-emerald-300":"text-red-300"}`}>{delta>=0?"+":""}${delta.toFixed(2)} equity change in selected period</p></div>;
          })() : <div className="mt-3 rounded-lg border border-dashed border-white/10 p-5 text-center text-xs text-zinc-500">Collecting equity history. A chart will appear after at least two paper-engine snapshots. History is recorded on each successful 15-minute Cron cycle.</div>}
        </div>
        <div className="mt-3 flex flex-wrap gap-2"><button disabled={paperBusy||paper.settings.enabled===1} onClick={()=>paperAction("start")} className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-black disabled:opacity-40">Start paper bot</button><button disabled={paperBusy||paper.settings.enabled!==1} onClick={()=>paperAction("stop")} className="rounded-lg border border-white/15 px-4 py-2 text-sm disabled:opacity-40">Stop bot</button><button disabled={paperBusy} onClick={()=>paperAction("reset")} className="rounded-lg border border-red-400/30 px-4 py-2 text-sm text-red-300 disabled:opacity-40">Reset $10k</button></div>
        {paperError&&<p className="mt-2 text-sm text-red-300">{paperError}</p>}
        <p className="mt-3 text-[11px] leading-5 text-zinc-500">ADAPTIVE PAPER MODE: simulated 1–50x leverage and dynamic margin per setup score · weak setups are skipped · total open margin capped at 8% of equity · max 20 open positions · 15m EMA 9/21 crossover · scan top 100 markets by volume · initial stop 1.5% (before fees/slippage). No fixed TP: hold while momentum persists, then exit on confirmed opposite EMA crossover or ATR-based trailing stop. Cron evaluates every 15 minutes once deployed.</p>

        <h3 className="mt-5 text-sm font-semibold">Trade history · Closed positions</h3>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <div className="rounded-lg bg-black/20 p-2"><p className="text-[10px] text-zinc-500">Closed trades</p><p className="font-mono text-base">{Number(paper.historyStats?.trades||0)}</p></div>
          <div className="rounded-lg bg-black/20 p-2"><p className="text-[10px] text-zinc-500">Win rate</p><p className="font-mono text-base">{paper.historyStats?.trades ? (Number(paper.historyStats.wins)/Number(paper.historyStats.trades)*100).toFixed(1) : "0.0"}%</p></div>
          <div className="rounded-lg bg-black/20 p-2"><p className="text-[10px] text-zinc-500">Realized total</p><p className={`font-mono text-base ${Number(paper.historyStats?.realized||0)>=0?"text-emerald-300":"text-red-300"}`}>{Number(paper.historyStats?.realized||0)>=0?"+":""}${Number(paper.historyStats?.realized||0).toFixed(2)}</p></div>
        </div>
        {paper.tradeHistory?.length ? <div className="mt-3 space-y-2">{paper.tradeHistory.map(t=>{
          const pnl=Number(t.realized_pnl||0), margin=Number(t.margin||0), roi=margin>0?pnl/margin*100:0;
          return <div key={t.id} className="rounded-lg border border-white/[0.06] bg-black/20 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2"><b>{t.symbol} · <span className={t.side==="LONG"?"text-emerald-300":"text-red-300"}>{t.side}</span></b><b className={pnl>=0?"text-emerald-300":"text-red-300"}>{pnl>=0?"+":""}${pnl.toFixed(4)} ({roi>=0?"+":""}{roi.toFixed(2)}%)</b></div>
            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-zinc-400">
              <span>Entry: <b className="text-zinc-200">{money(Number(t.entry_price))}</b></span><span>Exit: <b className="text-zinc-200">{t.exit_price==null?"—":money(Number(t.exit_price))}</b></span>
              <span>Leverage: <b className="text-zinc-200">{Number(t.leverage)||50}x</b></span><span>Margin: <b className="text-zinc-200">${money(margin)}</b></span>
              <span>Qty: <b className="text-zinc-200">{Number(t.qty).toLocaleString("en-US",{maximumFractionDigits:6})}</b></span><span>Closed: <b className="text-zinc-200">{t.closed_at?new Date(t.closed_at).toLocaleString():"—"}</b></span>
            </div>
          </div>;
        })}</div> : <p className="mt-2 rounded-lg border border-dashed border-white/10 p-4 text-center text-xs text-zinc-500">Belum ada posisi yang ditutup. Trade yang selesai akan muncul di sini.</p>}
        <h3 className="mt-5 text-sm font-semibold">Recent events</h3>{paper.events.slice(0,6).map((e,i)=><p key={i} className="mt-2 text-xs text-zinc-400">{e.event} {e.symbol||""} — {e.detail}</p>)}
      </section>}
      <section className="mt-3 rounded-xl border border-white/10 bg-[#171321] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Hyperliquid perpetual market scanner</h2>
            <p className="mt-1 text-xs text-zinc-500">Perpetual markets · Hyperliquid live market data</p>
          </div>
          <button onClick={loadMarket} disabled={refreshing} className="rounded-lg border border-white/10 px-3 py-2 text-xs hover:bg-white/5 disabled:opacity-50">{refreshing ? "Refreshing…" : "Refresh"}</button>
        </div>
        {marketError && <p className="mt-3 text-sm text-red-300">{marketError}</p>}
        {market && (
          <>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-400">
              <span><b className="text-white">{market.eligibleUsdtPerpetualCount}</b> perpetual markets</span>
              <span>Updated {new Date(market.scannedAt).toLocaleTimeString()}</span>
              <State ok={true}>Connected</State>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[440px] text-sm">
                <thead className="text-[11px] uppercase text-zinc-500">
                  <tr className="border-b border-white/10"><th className="py-2 text-left font-medium">Pair</th><th className="py-2 text-right font-medium">Last price</th><th className="py-2 text-right font-medium">24h</th><th className="py-2 text-right font-medium">24h volume (USDC)</th></tr>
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
            <p className="mt-3 text-[11px] text-zinc-500">{market.notice} Showing the 40 highest-volume pairs in the dashboard; the paper bot scans up to 100 highest-volume markets per cycle.</p>
          </>
        )}
      </section>
    </main>
  );
}
