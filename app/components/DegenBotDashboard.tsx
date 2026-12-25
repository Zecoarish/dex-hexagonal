"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, ExternalLink, Flame, RefreshCw, ShieldAlert, Wallet } from "lucide-react";
import DegenPaperEngine from "./DegenPaperEngine";

type Candidate = {
  address: string; name: string; symbol: string; priceUsd: number; marketCapUsd: number; liquidityUsd: number;
  volume1h: number; volume24h: number; change1h: number; change24h: number;
  buys1h: number; sells1h: number; score: number; buyRatio: number; txns1h: number;
  ageHours: number | null; boosted: boolean; warnings: string[]; pairUrl: string | null;
  dex: string; profileIcon: string | null; holderAnalysis: string;
};
type PumpFeed = { connected:boolean; status:string; message?:string; note?:string; scannedAt?:string; count?:number; launches:Array<{mint:string;name:string;symbol:string;creator:string|null;createdAt:string|null}> };
type Scan = {
  success: boolean; source: string; scannedAt: string; profileCount: number; pairCount: number;
  candidates: Candidate[]; sources: Record<string, {status:string;note:string}>; notice: string;
};
const money = (n:number) => n >= 1_000_000 ? "$"+(n/1_000_000).toFixed(2)+"m" : n >= 1_000 ? "$"+(n/1_000).toFixed(1)+"k" : "$"+n.toFixed(2);
const price = (n:number) => n > 0 && n < 0.01 ? "$"+n.toPrecision(4) : "$"+n.toLocaleString("en-US",{maximumFractionDigits:4});
function Status({status}:{status:string}) {
  const good = status === "CONNECTED";
  return <span className={`rounded-md px-2 py-1 text-[10px] font-semibold ${good ? "bg-emerald-400/10 text-emerald-300" : "bg-amber-400/10 text-amber-300"}`}>{status.replaceAll("_"," ")}</span>;
}
export default function DegenBotDashboard() {
  const [scan,setScan] = useState<Scan|null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [selected,setSelected] = useState<string|null>(null);
  const [pump,setPump] = useState<PumpFeed|null>(null);
  const [pumpError,setPumpError] = useState("");
  const loadPump = useCallback(async () => { try { const r=await fetch("/api/bot/degen/pumpfun",{cache:"no-store"}); const d=await r.json(); setPump(d as PumpFeed); setPumpError(""); } catch(e) { setPumpError(e instanceof Error?e.message:"Pump.fun feed unavailable"); } },[]);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { const r=await fetch("/api/bot/degen/scan",{cache:"no-store"}); const d=await r.json(); if(!r.ok) throw new Error(d.error||"Scanner unavailable"); setScan(d as Scan); }
    catch(e){setError(e instanceof Error?e.message:"Failed to scan");}
    finally{setLoading(false);}
  },[]);
  useEffect(()=>{void load(); void loadPump(); const t=window.setInterval(()=>{void load();void loadPump();},1000); return()=>window.clearInterval(t);},[load,loadPump]);
  const chosen=scan?.candidates.find(c=>c.address===selected);
  return <main className="mx-auto max-w-6xl p-4 text-white">
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-xs uppercase tracking-[0.2em] text-violet-300">HEXAGONAL / DEGEN LAB</p><h1 className="mt-1 flex items-center gap-2 text-2xl font-bold"><Flame className="text-violet-300"/> Degen Bot</h1><p className="mt-1 text-sm text-zinc-400">Solana memecoin discovery · independent demo account · paper-only</p></div>
      <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-300">PAPER MODE · $10,000</span>
    </div>
    <section className="mb-4 grid gap-3 sm:grid-cols-3">
      {[
        ["DEMO CAPITAL","$10,000","Separate from DEX and Strategy Lab"],
        ["SCORING","Market signals","Not an organic-volume verdict"],
        ["EXECUTION","Disabled","No live orders or wallet connection"]
      ].map(([a,b,c])=><div key={a} className="rounded-xl border border-white/10 bg-[#171321] p-4"><p className="text-[10px] tracking-wider text-zinc-500">{a}</p><p className="mt-1 text-lg font-semibold">{b}</p><p className="mt-1 text-xs text-zinc-500">{c}</p></div>)}
    </section>
    <section className="mb-4 rounded-xl border border-white/10 bg-[#171321] p-4">
      <div className="mb-3 flex items-center justify-between gap-3"><div><h2 className="font-semibold">Data-source connections</h2><p className="mt-1 text-xs text-zinc-500">Only verified connections are marked connected.</p></div><button onClick={()=>void load()} disabled={loading} className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs hover:bg-white/5 disabled:opacity-50"><RefreshCw size={14} className={loading?"animate-spin":""}/> Refresh</button></div>
      <div className="grid gap-2 sm:grid-cols-3">
        {Object.entries(scan?.sources||{dexScreener:{status:"CHECKING",note:"Fetching live public market data."},gmgn:{status:"NEEDS_API_KEY",note:"Wallet labels and cluster analysis require GMGN API access."},pumpfun:{status:"NEEDS_DATA_SOURCE",note:"Need a launch/trade data feed; official API is not market-wide."}}).map(([name,s])=><div key={name} className="rounded-lg bg-black/20 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold">{name==="dexScreener"?"DEX Screener":name==="gmgn"?"GMGN":"Pump.fun"}</span><Status status={s.status}/></div><p className="mt-2 text-xs leading-5 text-zinc-400">{s.note}</p></div>)}
      </div>
    </section>
    <DegenPaperEngine candidates={scan?.candidates || []} />
    <section className="mb-4 rounded-xl border border-white/10 bg-[#171321] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="font-semibold">Pump.fun launch feed</h2><p className="mt-1 text-xs text-zinc-500">On-chain create events · creator wallet and mint address</p></div>
        <span className={`rounded-md px-2 py-1 text-[10px] font-semibold ${pump?.connected?"bg-emerald-400/10 text-emerald-300":"bg-amber-400/10 text-amber-300"}`}>{pump?.status?.replaceAll("_"," ")||"CHECKING"}</span>
      </div>
      {pumpError&&<p className="mt-3 text-xs text-red-300">{pumpError}</p>}
      {!pump?.connected&&<div className="mt-3 rounded-lg bg-black/20 p-3 text-xs leading-5 text-zinc-300">{pump?.message||"Checking Bitquery connection…"}<p className="mt-2 text-[10px] text-zinc-500">Store BITQUERY_CLIENT_ID and BITQUERY_CLIENT_SECRET as server-side Cloudflare Worker secrets. Use the OAuth client credentials from your Bitquery application; never put credentials in frontend code or GitHub.</p></div>}
      {pump?.connected&&<div className="mt-3 space-y-2">
        {pump.launches.length===0&&<p className="text-xs text-zinc-400">No launch events returned in this response.</p>}
        {pump.launches.slice(0,12).map(item=><div key={item.mint} className="rounded-lg bg-black/20 p-3">
          <div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold">{item.symbol} <span className="font-normal text-zinc-400">{item.name}</span></span><span className="text-[10px] text-zinc-500">{item.createdAt?new Date(item.createdAt).toLocaleString():"time n/a"}</span></div>
          <p className="mt-2 break-all rounded bg-black/30 p-2 font-mono text-[11px] text-zinc-300">MINT: {item.mint}</p>
          <div className="mt-2 flex flex-wrap gap-3 text-[11px]">
            <button onClick={()=>void navigator.clipboard?.writeText(item.mint)} className="text-violet-300 underline">Copy mint</button>
            <a href={"https://solscan.io/token/"+item.mint} target="_blank" rel="noreferrer" className="text-violet-300 underline">Solscan ↗</a>
            <a href={"https://dexscreener.com/solana/"+item.mint} target="_blank" rel="noreferrer" className="text-violet-300 underline">DEX Screener ↗</a>
          </div>
          <p className="mt-2 break-all text-[10px] text-zinc-500">Creator: {item.creator||"not returned"}</p>
        </div>)}
        <p className="text-[10px] text-zinc-500">{pump.note}</p>
      </div>}
    </section>
    <section className="rounded-xl border border-white/10 bg-[#171321] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">Solana token scanner</h2><p className="mt-1 text-xs text-zinc-500">Latest DEX Screener profiles matched to live Solana pairs</p></div><div className="text-right text-[11px] text-zinc-500">{scan?new Date(scan.scannedAt).toLocaleTimeString():"—"}<div>{scan?.candidates.length||0} candidates</div></div></div>
      {error&&<div className="mt-3 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-300">{error}</div>}
      {loading&&!scan&&<p className="py-8 text-center text-sm text-zinc-400">Scanning Solana token profiles…</p>}
      {scan&&scan.candidates.length===0&&<p className="py-8 text-center text-sm text-zinc-400">No matching Solana pairs found in this scan.</p>}
      {scan&&scan.candidates.length>0&&<div className="mt-4 space-y-2">
        {scan.candidates.map(c=><button key={c.address} onClick={()=>setSelected(selected===c.address?null:c.address)} className={`w-full rounded-lg border p-3 text-left transition ${selected===c.address?"border-violet-400/50 bg-violet-400/[0.06]":"border-white/[0.07] bg-black/15 hover:bg-white/[0.03]"}`}>
          <div className="flex items-center gap-3">
            {c.profileIcon?<img src={c.profileIcon} alt="" className="h-9 w-9 rounded-full bg-black/30 object-cover"/>:<div className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-400/10 text-xs font-bold text-violet-300">{c.symbol.slice(0,2)}</div>}
            <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{c.symbol}</span><span className="truncate text-xs text-zinc-500">{c.name}</span>{c.boosted&&<span className="rounded bg-amber-400/10 px-1.5 py-0.5 text-[9px] text-amber-300">BOOSTED</span>}</div><p className="mt-0.5 text-[10px] text-zinc-400">{c.dex} · {c.ageHours===null?"age n/a":c.ageHours.toFixed(1)+"h"}</p>
              <p className="mt-1 break-all font-mono text-[10px] text-zinc-500">CA: {c.address}</p></div>
            <div className="text-right"><div className={`font-mono text-sm font-bold ${c.score>=65?"text-emerald-300":c.score>=45?"text-amber-300":"text-red-300"}`}>{c.score}/100</div><p className="text-[9px] text-zinc-500">signal score</p></div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-xs sm:grid-cols-5">
            <div><p className="text-[10px] text-zinc-500">Price</p><p className="mt-0.5 font-mono">{price(c.priceUsd)}</p></div>
            <div><p className="text-[10px] text-zinc-500">MCAP</p><p className="mt-0.5 font-mono">{money(c.marketCapUsd)}</p></div><div><p className="text-[10px] text-zinc-500">Liquidity</p><p className="mt-0.5 font-mono">{money(c.liquidityUsd)}</p></div>
            <div><p className="text-[10px] text-zinc-500">Vol 1h</p><p className="mt-0.5 font-mono">{money(c.volume1h)}</p></div>
            <div><p className="text-[10px] text-zinc-500">Buy ratio 1h</p><p className="mt-0.5 font-mono">{c.buyRatio}%</p></div>
            <div><p className="text-[10px] text-zinc-500">1h change</p><p className={`mt-0.5 font-mono ${c.change1h>=0?"text-emerald-300":"text-red-300"}`}>{c.change1h>=0?"+":""}{c.change1h.toFixed(1)}%</p></div>
          </div>
          {selected===c.address&&<div className="mt-3 border-t border-white/10 pt-3">
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div className="rounded bg-black/20 p-2"><span className="text-zinc-500">1h buys / sells</span><p className="mt-1 font-mono">{c.buys1h} / {c.sells1h}</p></div>
              <div className="rounded bg-black/20 p-2"><span className="text-zinc-500">1h transactions</span><p className="mt-1 font-mono">{c.txns1h}</p></div>
              <div className="rounded bg-black/20 p-2"><span className="text-zinc-500">24h volume</span><p className="mt-1 font-mono">{money(c.volume24h)}</p></div>
              <div className="rounded bg-black/20 p-2"><span className="text-zinc-500">24h change</span><p className={`mt-1 font-mono ${c.change24h>=0?"text-emerald-300":"text-red-300"}`}>{c.change24h>=0?"+":""}{c.change24h.toFixed(1)}%</p></div>
              <div className="rounded bg-black/20 p-2 sm:col-span-2"><span className="text-zinc-500">Holder / wallet graph</span><p className="mt-1 text-amber-300">Not analyzed · GMGN pending</p></div>
            </div>
            <div className="mt-3 flex flex-wrap gap-3 text-xs">
              <button onClick={()=>void navigator.clipboard?.writeText(c.address)} className="text-violet-300 underline">Copy contract address</button>
              <a href={"https://solscan.io/token/"+c.address} target="_blank" rel="noreferrer" onClick={e=>e.stopPropagation()} className="text-violet-300 underline">Open Solscan ↗</a>
              <a href={"https://dexscreener.com/solana/"+c.address} target="_blank" rel="noreferrer" onClick={e=>e.stopPropagation()} className="text-violet-300 underline">Open DEX Screener ↗</a>
            </div>
            {c.warnings.length>0&&<div className="mt-2 flex flex-wrap gap-1.5">{c.warnings.map(w=><span key={w} className="rounded bg-amber-400/10 px-2 py-1 text-[10px] text-amber-200"><AlertTriangle size={10} className="mr-1 inline"/>{w}</span>)}</div>}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><span className="text-[10px] text-zinc-500">Signal score is heuristic; it cannot prove organic activity.</span>{c.pairUrl&&<a href={c.pairUrl} target="_blank" rel="noreferrer" onClick={e=>e.stopPropagation()} className="inline-flex items-center gap-1 text-xs text-violet-300 hover:text-violet-200">Open pair <ExternalLink size={12}/></a>}</div>
          </div>}
        </button>)}
      </div>}
      {scan&&<p className="mt-4 rounded-lg border border-amber-400/15 bg-amber-400/[0.04] p-3 text-[11px] leading-5 text-amber-100/80"><ShieldAlert size={13} className="mr-1 inline"/> {scan.notice}</p>}
    </section>
    <p className="mt-4 text-center text-[10px] text-zinc-600">Independent Degen Bot module · no wallet connection · no live execution.</p>
  </main>;
}
