"use client";

import React, { useState } from "react";
import ShareCard, { ShareData } from "./ShareCard";
import { Share2 } from "lucide-react";
import { Position, Trade, decOf, fmt, pnlOf } from "../lib/trading";
import type { Prices } from "../hooks/useLivePrices";

type Props = {
  positions: Position[];
  history: Trade[];
  prices: Prices;
  balance: number;
  onClose: (id: number) => void;
  onReverse: (id: number) => void;
  onEdit: (id: number, tp: number | null, sl: number | null) => string | null;
  onSelectPair: (pair: string) => void;
};

const G = "text-[#4ade80]";
const R = "text-[#f87171]";
const field = "w-full bg-black/40 border border-white/[0.08] rounded-lg px-3 py-2 text-[12px] font-mono text-white focus:outline-none focus:border-violet-400/50";
const head = "px-3 py-2 text-[10px] font-medium text-zinc-500 whitespace-nowrap text-right";
const cell = "px-3 py-3 text-[11px] font-mono tabular-nums text-zinc-200 whitespace-nowrap text-right border-t border-white/[0.05]";

function PositionRow({ p, mark, onClose, onReverse, onEdit, onSelectPair, onShare }: {
  p: Position; mark: number | null; onClose: (id:number)=>void; onReverse:(id:number)=>void;
  onEdit:(id:number,tp:number|null,sl:number|null)=>string|null; onSelectPair:(pair:string)=>void; onShare:(d:ShareData)=>void;
}) {
  const [editing,setEditing]=useState(false);
  const [tp,setTp]=useState(p.tp?String(p.tp):"");
  const [sl,setSl]=useState(p.sl?String(p.sl):"");
  const [err,setErr]=useState("");
  const d=decOf(p.pair), price=mark??p.entry, pnl=pnlOf(p,price), roi=p.margin?pnl/p.margin*100:0;
  const positive=pnl>=0, roe=roi;
  const save=()=>{const e=onEdit(p.id,tp?Number(tp):null,sl?Number(sl):null);setErr(e??"");if(!e)setEditing(false);};
  return <>
    <tr className="hover:bg-white/[0.025]">
      <td className="px-3 py-3 border-t border-white/[0.05] whitespace-nowrap text-left">
        <button type="button" onClick={()=>onSelectPair(p.pair)} className="text-[12px] font-semibold text-violet-200 hover:text-violet-100 hover:underline underline-offset-4">{p.pair}/USD ↗</button>
        <div className={`mt-1 text-[9px] font-semibold ${p.side==="LONG"?"text-[#4ade80]":"text-[#f87171]"}`}>{p.side} · {fmt(p.lev,1)}x</div>
      </td>
      <td className={cell}>${fmt(p.margin)}</td>
      <td className={cell}>{fmt(p.qty,6)}</td>
      <td className={cell}>{fmt(p.qty*price)}</td>
      <td className={cell}>{fmt(p.entry,d)}</td>
      <td className={cell}>{fmt(price,d)}</td>
      <td className={`${cell} ${positive?"!text-[#4ade80]":"!text-[#f87171]"} ${positive?"bg-[#4ade80]/[0.07]":"bg-[#f87171]/[0.08]"}`}>{positive?"+":""}${fmt(pnl)}<div className={`text-[9px] ${positive?"!text-[#4ade80]":"!text-[#f87171]"}`}>{positive?"+":""}{fmt(roi)}% ROI</div></td>
      <td className={cell}><span className="text-[#55D6A0]">{p.tp?fmt(p.tp,d):"—"}</span><span className="text-zinc-700 mx-1">/</span><span className="text-[#F08A9A]">{p.sl?fmt(p.sl,d):"—"}</span></td>
      <td className="px-3 py-3 border-t border-white/[0.05] whitespace-nowrap text-right">
        <button onClick={()=>setEditing(v=>!v)} className="rounded-md border border-white/10 px-2 py-1.5 text-[10px] text-zinc-300 hover:border-violet-400/40">TP/SL</button>
        <button onClick={()=>onShare({pair:p.pair,side:p.side,lev:p.lev,pnl,roe,entry:p.entry,mark:price,closed:false,margin:p.margin})} className="ml-1 inline-flex items-center gap-1 rounded-md border border-violet-400/25 bg-violet-400/10 px-2 py-1.5 text-[10px] text-violet-200"><Share2 size={12}/> Share</button><button onClick={()=>onReverse(p.id)} className="ml-1 rounded-md border border-white/10 px-2 py-1.5 text-[10px] text-zinc-300">Reverse</button><button onClick={()=>onClose(p.id)} className="ml-1 rounded-md border border-white/10 px-2 py-1.5 text-[10px] text-zinc-300 hover:text-red-300">Close</button>
      </td>
    </tr>
    {editing&&<tr><td colSpan={9} className="border-t border-white/[0.05] bg-white/[0.02] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <input type="number" inputMode="decimal" placeholder="TP price" value={tp} onChange={e=>setTp(e.target.value)} className={field+" max-w-40"}/>
        <input type="number" inputMode="decimal" placeholder="SL price" value={sl} onChange={e=>setSl(e.target.value)} className={field+" max-w-40"}/>
        <button onClick={save} className="rounded-md bg-violet-400 px-4 py-2 text-[11px] font-semibold text-[#100D19]">Save</button>
        <button onClick={()=>setEditing(false)} className="rounded-md border border-white/10 px-3 py-2 text-[11px] text-zinc-400">Cancel</button>
        {err&&<span className="text-[10px] text-red-300">{err}</span>}
      </div>
    </td></tr>}
  </>;
}

export default function PositionsPanel({ positions, history, prices, balance, onClose, onReverse, onEdit, onSelectPair }: Props) {
  const [tab,setTab]=useState<"pos"|"hist">("pos");
  const [share,setShare]=useState<ShareData|null>(null);
  return <div className="bg-[#100D19] border border-white/[0.06] rounded-xl p-3 sm:p-4">
    <div className="flex gap-5 border-b border-white/[0.06] mb-1">
      <button onClick={()=>setTab("pos")} className={`pb-2 text-[12px] font-medium border-b-2 -mb-px ${tab==="pos"?"border-violet-400 text-violet-200":"border-transparent text-zinc-500"}`}>Positions ({positions.length})</button>
      <button onClick={()=>setTab("hist")} className={`pb-2 text-[12px] font-medium border-b-2 -mb-px ${tab==="hist"?"border-violet-400 text-violet-200":"border-transparent text-zinc-500"}`}>History</button>
    </div>
    {tab==="pos" ? positions.length ? <div className="overflow-x-auto [scrollbar-width:thin]">
      <table className="w-full min-w-[900px] border-collapse">
        <thead><tr><th className={head+" !text-left"}>Market</th><th className={head}>Margin</th><th className={head}>Size</th><th className={head}>Value</th><th className={head}>Entry Price</th><th className={head}>Mark Price</th><th className={head}>Est. PnL / ROI</th><th className={head}>TP / SL</th><th className={head}>Actions</th></tr></thead>
        <tbody>{positions.map(p=><PositionRow key={p.id} p={p} mark={prices[p.pair]?.price??null} onClose={onClose} onReverse={onReverse} onEdit={onEdit} onSelectPair={onSelectPair} onShare={setShare}/>)}</tbody>
      </table>
    </div> : <p className="py-8 text-center text-[12px] text-zinc-500">No open positions yet.</p> : history.length ? <div className="overflow-x-auto"><table className="w-full min-w-[520px]"><thead><tr><th className={head+" !text-left"}>Market</th><th className={head}>Side</th><th className={head}>Entry → Exit</th><th className={head}>Realized PnL</th><th className={head}>Reason</th></tr></thead><tbody>{history.map(h=><tr key={h.id}><td className={cell+" !text-left !font-semibold"}>{h.pair}/USD</td><td className={cell+(h.side==="LONG"?" "+G:" "+R)}>{h.side}</td><td className={cell}>{fmt(h.entry,decOf(h.pair))} → {fmt(h.exit,decOf(h.pair))}</td><td className={cell+(h.pnl>=0?" !text-[#4ade80]":" !text-[#f87171]")}>{h.pnl>=0?"+":""}${fmt(h.pnl)}</td><td className={cell}>{h.reason}</td></tr>)}</tbody></table></div> : <p className="py-8 text-center text-[12px] text-zinc-500">No trade history yet.</p>}
    {share && <ShareCard data={share} onClose={()=>setShare(null)}/>}
  </div>;
}
