"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type Candidate = { address:string; name:string; symbol:string; priceUsd:number; marketCapUsd:number; liquidityUsd:number; score:number; pairUrl:string|null; ageHours:number|null; boosted:boolean; buyRatio:number; buys1h:number; sells1h:number; volume1h:number };
type Position = { address:string; symbol:string; name:string; entry:number; mark:number; qty:number; margin:number; openedAt:string; score:number };
type Trade = { address:string; symbol:string; entry:number; exit:number; pnl:number; margin?:number; roi?:number; closedAt:string; reason:string };
type State = { active:boolean; cash:number; positions:Position[]; history:Trade[]; blockedAddresses:string[] };
const KEY="hexagonal_degen_paper_v1";
const initial:State={active:false,cash:10000,positions:[],history:[],blockedAddresses:[]};
const fmt=(n:number)=>"$"+n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
export default function DegenPaperEngine({candidates}:{candidates:Candidate[]}) {
  const [state,setState]=useState<State>(initial);
  const [ready,setReady]=useState(false);
  const positionsRef=useRef(state.positions);
  positionsRef.current=state.positions;
  useEffect(()=>{try{const raw=localStorage.getItem(KEY);if(raw){const parsed=JSON.parse(raw) as State;setState({...initial,...parsed,blockedAddresses:parsed.blockedAddresses||[]});}}catch{}setReady(true);},[]);
  useEffect(()=>{if(ready)localStorage.setItem(KEY,JSON.stringify(state));},[state,ready]);
  useEffect(()=>{
    if(!ready||!state.active||!candidates.length)return;
    setState(prev=>{
      if(!prev.active)return prev;
      let cash=prev.cash;
      const byAddress=new Map(candidates.map(c=>[c.address,c]));
      const history=[...prev.history];
      const positions=prev.positions.flatMap(p=>{
        const c=byAddress.get(p.address); if(!c||!c.priceUsd)return [p];
        const pnl=(c.priceUsd-p.entry)*p.qty;
        const roi=p.margin>0?pnl/p.margin:0;
        if(false){
          cash+=p.margin+pnl;
          history.unshift({address:p.address,symbol:p.symbol,entry:p.entry,exit:c.priceUsd,pnl,margin:p.margin,roi,closedAt:new Date().toISOString(),reason:roi>=0.25?"TAKE PROFIT":"STOP LOSS"});
          return [];
        }
        return [{...p,mark:c.priceUsd}];
      });
      const open=new Set(positions.map(p=>p.address));
      const equity=cash+positions.reduce((s,p)=>s+p.margin+(p.mark-p.entry)*p.qty,0);
      const entries=candidates.filter(c=>!open.has(c.address)&&!prev.blockedAddresses.includes(c.address)&&c.priceUsd>0&&c.marketCapUsd>0&&c.marketCapUsd<10000);
      for(const c of entries){
        const margin=Math.min(cash,equity*0.03);
        if(margin<25)continue;
        const qty=margin/c.priceUsd;
        positions.push({address:c.address,symbol:c.symbol,name:c.name,entry:c.priceUsd,mark:c.priceUsd,qty,margin,openedAt:new Date().toISOString(),score:c.score});
        cash-=margin;open.add(c.address);
      }
      return {...prev,cash,positions,history:history.slice(0,100)};
    });
  },[candidates,ready,state.active]);
  useEffect(()=>{
    if(!ready||!state.active)return;
    let busy=false;
    const refresh=async()=>{
      if(busy)return;
      busy=true;
      try{
        const currentPositions=positionsRef.current;
        if(currentPositions.length===0)return;
        const addresses=currentPositions.map(p=>p.address).slice(0,30);
        const response=await fetch("/api/bot/degen/prices?addresses="+encodeURIComponent(addresses.join(",")),{cache:"no-store"});
        if(!response.ok)throw new Error("Price refresh unavailable");
        const data=await response.json() as {prices?:Record<string,number>};
        const prices=data.prices||{};
        setState(prev=>{
          if(!prev.active)return prev;
          let cash=prev.cash;
          const history=[...prev.history];
          const positions=prev.positions.flatMap(p=>{
            const mark=Number(prices[p.address]);
            if(!Number.isFinite(mark)||mark<=0)return [p];
            const pnl=(mark-p.entry)*p.qty;
            const roi=p.margin>0?pnl/p.margin:0;
            if(false){
              cash+=p.margin+pnl;
              history.unshift({address:p.address,symbol:p.symbol,entry:p.entry,exit:mark,pnl,margin:p.margin,roi,closedAt:new Date().toISOString(),reason:roi>=0.25?"TAKE PROFIT":"STOP LOSS"});
              return [];
            }
            return {...p,mark};
          });
          return {...prev,cash,positions,history:history.slice(0,500)};
        });
      }catch(error){console.warn("DEGEN PRICE REFRESH",error);}
      finally{busy=false;}
    };
    void refresh();
    const timer=window.setInterval(()=>void refresh(),1000);
    return()=>window.clearInterval(timer);
  },[ready,state.active]);
  const unrealized=useMemo(()=>state.positions.reduce((s,p)=>s+(p.mark-p.entry)*p.qty,0),[state.positions]);
  const equity=state.cash+state.positions.reduce((s,p)=>s+p.margin,0)+unrealized;
  const realized=state.history.reduce((s,t)=>s+t.pnl,0);
  const totalPnl=equity-10000;
  const roiPct=totalPnl/10000*100;
  const wins=state.history.filter(t=>t.pnl>0).length;
  const winRate=state.history.length?wins/state.history.length*100:0;
  const closePosition=(address:string)=>{
    setState(prev=>{
      const p=prev.positions.find(x=>x.address===address);
      if(!p)return prev;
      const pnl=(p.mark-p.entry)*p.qty;
      const trade:Trade={address:p.address,symbol:p.symbol,entry:p.entry,exit:p.mark,pnl,margin:p.margin,roi:p.margin>0?pnl/p.margin:0,closedAt:new Date().toISOString(),reason:"MANUAL CLOSE"};
      return {...prev,cash:prev.cash+p.margin+pnl,positions:prev.positions.filter(x=>x.address!==address),history:[trade,...prev.history].slice(0,500),blockedAddresses:[...new Set([...prev.blockedAddresses,address])]};
    });
  };
  const closeAll=()=>{
    if(!state.positions.length)return;
    if(!confirm(`Close all ${state.positions.length} open paper positions?`))return;
    setState(prev=>{
      const closed=prev.positions.map(p=>{
        const pnl=(p.mark-p.entry)*p.qty;
        return {trade:{address:p.address,symbol:p.symbol,entry:p.entry,exit:p.mark,pnl,margin:p.margin,roi:p.margin>0?pnl/p.margin:0,closedAt:new Date().toISOString(),reason:"MANUAL CLOSE ALL"},returned:p.margin+pnl};
      });
      return {...prev,cash:prev.cash+closed.reduce((sum,x)=>sum+x.returned,0),positions:[],history:[...closed.map(x=>x.trade),...prev.history].slice(0,500),blockedAddresses:[...new Set([...prev.blockedAddresses,...prev.positions.map(p=>p.address)])]};
    });
  };
  const reset=()=>{if(confirm("Reset akun demo $10,000 dan hapus riwayat paper trade?"))setState(initial);};
  if(!ready)return null;
  return <section className="mb-4 rounded-xl border border-violet-400/20 bg-[#171321] p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-[10px] tracking-widest text-violet-300">PAPER EXECUTION ENGINE</p><h2 className="mt-1 text-lg font-semibold">Degen Bot Control</h2><p className="mt-1 text-xs text-zinc-400">BRUTAL MODE · $1 per token · MCAP < $10k · no TP/SL · paper only</p></div>
      <div className="flex gap-2"><button onClick={()=>setState(s=>({...s,active:!s.active}))} className={`rounded-lg px-4 py-2 text-xs font-bold ${state.active?"bg-red-500/15 text-red-300 border border-red-400/30":"bg-emerald-400 text-black"}`}>{state.active?"STOP BOT":"START BOT"}</button><button onClick={reset} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-400">Reset</button></div>
    </div>
    <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {[["STATUS",state.active?"RUNNING":"STOPPED"],["EQUITY",fmt(equity)],["TOTAL PNL",(totalPnl>=0?"+":"")+fmt(totalPnl)+" ("+(roiPct>=0?"+":"")+roiPct.toFixed(2)+"%)"],["REALIZED PNL",fmt(realized)],["UNREALIZED PNL",fmt(unrealized)],["WIN RATE",winRate.toFixed(1)+"%"],["CLOSED TRADES",String(state.history.length)],["OPEN POSITIONS",String(state.positions.length)]].map(([k,v])=><div key={k} className="rounded-lg bg-black/20 p-3"><p className="text-[9px] text-zinc-500">{k}</p><p className="mt-1 text-sm font-semibold">{v}</p></div>)}
    </div>
    <div className="mt-3 rounded-lg bg-black/20 p-3 text-[11px] leading-5 text-zinc-400">BRUTAL MODE: auto-buy every newly detected pair with reported market cap below $10,000 at a fixed $1 demo allocation per token. No score, liquidity, age, boost, TP or SL filter. Missing market cap is skipped. Price polling every 1 second where API responds; this is browser-based paper simulation, not a server bot or live execution.</div>
    <div className="mt-4"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Open paper positions ({state.positions.length})</h3><button onClick={closeAll} disabled={!state.positions.length} className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300 disabled:opacity-40">Close All</button></div>{state.positions.length===0?<p className="text-xs text-zinc-500">Belum ada posisi. Tekan Start Bot; entry hanya jika kandidat memenuhi filter.</p>:<div className="space-y-2">{state.positions.map(p=>{const pnl=(p.mark-p.entry)*p.qty;return <div key={p.address} className="rounded-lg border border-white/[0.07] bg-black/15 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><b className="text-sm">{p.symbol}</b><p className="text-xs text-zinc-300">{p.name}</p></div><b className={pnl>=0?"text-emerald-300":"text-red-300"}>{pnl>=0?"+":""}{fmt(pnl)} ({p.margin>0?(pnl/p.margin*100).toFixed(2):"0.00"}%)</b></div><p className="mt-2 break-all font-mono text-[10px] text-zinc-400">Mint: {p.address}</p><div className="mt-2 flex flex-wrap gap-3 text-[11px]"><a href={"https://dexscreener.com/solana/"+p.address} target="_blank" rel="noreferrer" className="text-violet-300 underline">DEX Screener ↗</a><a href={"https://solscan.io/token/"+p.address} target="_blank" rel="noreferrer" className="text-violet-300 underline">Solscan ↗</a><button onClick={()=>void navigator.clipboard?.writeText(p.address)} className="text-zinc-300 underline">Copy mint</button><button onClick={()=>closePosition(p.address)} className="rounded-md border border-red-400/30 px-2 py-1 text-red-300">Close position</button></div><p className="mt-2 text-[10px] text-zinc-400">Entry {p.entry} · Mark {p.mark} · Qty {p.qty.toLocaleString("en-US",{maximumFractionDigits:2})} · Margin {fmt(p.margin)} · Score {p.score}</p></div>})}</div>}</div>
    <div className="mt-4"><h3 className="mb-2 text-sm font-semibold">Recent realized trades</h3>{state.history.length===0?<p className="text-xs text-zinc-500">Belum ada trade yang ditutup.</p>:<div className="space-y-1">{state.history.slice(0,8).map((t,i)=><div key={t.address+t.closedAt+i} className="rounded bg-black/15 p-3 text-[10px]"><div className="flex items-center justify-between gap-2"><span><b>{t.symbol}</b> · {t.reason}</span><b className={t.pnl>=0?"text-emerald-300":"text-red-300"}>{t.pnl>=0?"+":""}{fmt(t.pnl)} ({((t.roi??(t.margin?(t.pnl/t.margin):0))*100).toFixed(2)}%)</b></div><p className="mt-1 text-zinc-500">Entry {t.entry} → Exit {t.exit} · Margin {fmt(t.margin||0)} · {new Date(t.closedAt).toLocaleString()}</p><a href={"https://dexscreener.com/solana/"+t.address} target="_blank" rel="noreferrer" className="mt-1 inline-block text-violet-300 underline">View coin ↗</a></div>)}</div>}</div>
  </section>;
}
