"use client";

import React, { useState } from "react";
import { MarginMode, OpenOrder, Pair, Position, Side, estLiq, fmt } from "../lib/trading";

type Props = {
  pair: Pair;
  mark: number | null;
  balance: number;
  existing: Position | undefined;
  onOpen: (o: OpenOrder) => string | null;
};

const field = "w-full bg-[#0B0911] border border-white/[0.09] rounded-md px-3 py-3 text-[13px] font-mono text-[#F4F1FA] placeholder:text-zinc-600 focus:outline-none focus:border-violet-400/60 transition";
const muted = "text-[11px] text-zinc-500";

function Metric({ label, value, accent = "" }: { label: string; value: string; accent?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <span className="text-[11px] text-zinc-500">{label}</span>
      <span className={`text-[11px] font-mono tabular-nums text-right ${accent || "text-zinc-200"}`}>{value}</span>
    </div>
  );
}

// Order panel leverage controls
export default function OrderPanel({ pair, mark, balance, existing, onOpen }: Props) {
  const [side, setSide] = useState<Side>("LONG");
  const [orderType, setOrderType] = useState<"MARKET" | "LIMIT">("MARKET");
  const [limitPrice, setLimitPrice] = useState("");
  const [lev, setLev] = useState(10);
  const [levEditing, setLevEditing] = useState(false);
  const [margin, setMargin] = useState("100");
  const [marginMode, setMarginMode] = useState<MarginMode>("ISOLATED");
  const [tp, setTp] = useState("");
  const [sl, setSl] = useState("");
  const [err, setErr] = useState("");

  const isLong = side === "LONG";
  const L = Math.min(lev, pair.maxLev);
  const m = Number(margin) || 0;
  const liq = mark ? estLiq(side, mark, L, m, balance, marginMode) : null;
  const blocked = !!existing && existing.side !== side;
  const valid = !!mark && m > 0 && m <= balance && !blocked;

  const roe = (v: string) => {
    const x = Number(v);
    if (!x || !mark) return null;
    return ((x - mark) / mark) * L * 100 * (isLong ? 1 : -1);
  };
  const tpRoe = roe(tp);
  const slRoe = roe(sl);

  const submit = () => {
    const e = onOpen({
      type: orderType,
      limitPrice: orderType === "LIMIT" ? Number(limitPrice) : null,
      side,
      margin: m,
      lev: L,
      tp: tp ? Number(tp) : null,
      sl: sl ? Number(sl) : null,
      marginMode,
    });
    setErr(e ?? "");
    if (!e) {
      setTp("");
      setSl("");
    }
  };

  return (
    <aside className="bg-[#100D19] border border-white/[0.08] rounded-xl overflow-hidden">
      <div className="p-3 sm:p-4 space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <div className="relative">
            <label className="block text-[9px] uppercase tracking-wide text-zinc-500 mb-1">Order type</label>
            <select value={orderType} onChange={(e) => setOrderType(e.target.value as "MARKET" | "LIMIT")} className="w-full appearance-none rounded-lg bg-[#0B0911] border border-white/10 px-2.5 py-3 pr-6 text-[11px] text-zinc-100 focus:outline-none focus:border-violet-400/50">
              <option value="MARKET">Market</option><option value="LIMIT">Limit</option>
            </select>
            <span className="pointer-events-none absolute right-2 top-[27px] text-zinc-500">⌄</span>
          </div>
          <div className="relative">
            <label className="block text-[9px] uppercase tracking-wide text-zinc-500 mb-1">Margin</label>
            <select value={marginMode} onChange={(e) => setMarginMode(e.target.value as MarginMode)} className="w-full appearance-none rounded-lg bg-[#0B0911] border border-white/10 px-2.5 py-3 pr-6 text-[11px] text-zinc-100 focus:outline-none focus:border-violet-400/50">
              <option value="CROSS">Cross</option><option value="ISOLATED">Isolated</option>
            </select>
            <span className="pointer-events-none absolute right-2 top-[27px] text-zinc-500">⌄</span>
          </div>
          <div className="relative">
            <label className="block text-[9px] uppercase tracking-wide text-zinc-500 mb-1">Leverage</label>
            <button type="button" onClick={() => setLevEditing((v) => !v)} className={`w-full rounded-lg bg-[#0B0911] border px-2.5 py-3 text-left text-[11px] font-mono text-zinc-100 transition ${levEditing ? "border-violet-400/60" : "border-white/10"}`}>{L}x <span className="float-right text-zinc-500">⌄</span></button>
            {levEditing && (
              <div className="absolute z-20 top-full right-0 mt-2 w-[min(280px,85vw)] rounded-xl border border-white/10 bg-[#171321] shadow-2xl p-3">
                <div className="flex items-center justify-between mb-3"><span className="text-[11px] text-zinc-400">Adjust leverage</span><button type="button" onClick={() => setLevEditing(false)} className="text-[10px] text-violet-300">Done</button></div>
                <div className="flex items-center gap-2"><input type="number" inputMode="numeric" min={1} max={pair.maxLev} value={L} onChange={(e) => setLev(Math.max(1, Math.min(pair.maxLev, Math.round(Number(e.target.value) || 1))))} className="w-20 rounded-md border border-white/10 bg-[#0B0911] px-2 py-2 text-[13px] font-mono text-violet-100 focus:outline-none focus:border-violet-400/60"/><span className="text-[10px] text-zinc-500">Max {pair.maxLev}x</span></div>
                <input type="range" min={1} max={pair.maxLev} step={1} value={L} onChange={(e) => setLev(Number(e.target.value))} className="w-full accent-[#8B5CF6] mt-3"/>
                <div className="flex justify-between mt-1">{[1,5,10,20,pair.maxLev].filter((x,i,a)=>a.indexOf(x)===i).map(x=><button key={x} type="button" onClick={()=>setLev(x)} className="text-[10px] text-zinc-400 hover:text-violet-200">{x}x</button>)}</div>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#0B0911] p-1 border border-white/[0.06]">
          <button type="button" onClick={() => { setSide("LONG"); setErr(""); }} className={`min-h-12 rounded-lg text-[14px] font-semibold transition ${isLong ? "bg-[#55D69B] text-[#07150F] shadow-sm" : "text-zinc-400 hover:text-zinc-100"}`}>Long</button>
          <button type="button" onClick={() => { setSide("SHORT"); setErr(""); }} className={`min-h-12 rounded-lg text-[14px] font-semibold transition ${!isLong ? "bg-[#E56F83] text-[#1B080D] shadow-sm" : "text-zinc-400 hover:text-zinc-100"}`}>Short</button>
        </div>

        <div className="flex items-center justify-between text-[11px]">
          <span className="text-zinc-400">Available to trade</span><span className="font-mono text-zinc-200">${fmt(balance)} USD</span>
        </div>

        {orderType === "LIMIT" && (
          <div>
            <label className="block text-[10px] text-zinc-500 mb-1.5">Limit price</label>
            <input type="number" inputMode="decimal" placeholder={mark ? fmt(mark,pair.decimals) : "Enter limit price"} value={limitPrice} onChange={(e)=>setLimitPrice(e.target.value)} className={field}/>
          </div>
        )}

        <div className="rounded-xl border border-white/[0.08] bg-[#0B0911] p-3">
          <div className="flex items-center justify-between mb-2"><label className="text-[12px] text-zinc-300">Margin / Order Size</label><span className="text-[10px] text-zinc-500">USD</span></div>
          <input type="number" inputMode="decimal" value={margin} onChange={(e)=>setMargin(e.target.value)} className="w-full bg-transparent text-[20px] font-mono text-violet-200 placeholder:text-zinc-600 focus:outline-none" placeholder="0.00"/>
          <input type="range" min={0} max={Math.max(balance,1)} step={Math.max(balance/1000,0.01)} value={Math.min(m,Math.max(balance,1))} onChange={(e)=>setMargin(e.target.value)} className="w-full accent-[#8B5CF6] mt-4 cursor-pointer"/>
          <div className="flex justify-between text-[9px] text-zinc-600 mt-1"><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="flex items-center gap-2 text-[11px] text-zinc-400"><input type="checkbox" checked={!!tp} onChange={(e)=>setTp(e.target.checked ? (mark ? String(Number((mark*(isLong?1.02:0.98)).toFixed(pair.decimals))) : "") : "")} className="accent-[#8B5CF6]"/>Take Profit</label>
          <label className="flex items-center gap-2 text-[11px] text-zinc-400"><input type="checkbox" checked={!!sl} onChange={(e)=>setSl(e.target.checked ? (mark ? String(Number((mark*(isLong?0.98:1.02)).toFixed(pair.decimals))) : "") : "")} className="accent-[#8B5CF6]"/>Stop Loss</label>
        </div>
        {(!!tp || !!sl) && <div className="grid grid-cols-2 gap-2">
          {!!tp && <div><label className="block text-[10px] text-zinc-500 mb-1">TP trigger</label><input type="number" inputMode="decimal" value={tp} onChange={(e)=>setTp(e.target.value)} className={field+" !py-2.5 !text-[11px]"}/>{tpRoe!==null&&<p className={`text-[10px] mt-1 font-mono ${tpRoe>=0?"text-[#55D6A0]":"text-[#F08A9A]"}`}>{tpRoe>=0?"+":""}{fmt(tpRoe,1)}% ROE</p>}</div>}
          {!!sl && <div><label className="block text-[10px] text-zinc-500 mb-1">SL trigger</label><input type="number" inputMode="decimal" value={sl} onChange={(e)=>setSl(e.target.value)} className={field+" !py-2.5 !text-[11px]"}/>{slRoe!==null&&<p className={`text-[10px] mt-1 font-mono ${slRoe>=0?"text-[#55D6A0]":"text-[#F08A9A]"}`}>{slRoe>=0?"+":""}{fmt(slRoe,1)}% ROE</p>}</div>}
        </div>}

        <div className="border-t border-white/[0.07] pt-2">
          <Metric label="Order value" value={`${fmt(m*L)} USD`}/>
          <Metric label="Est. liquidation price" value={liq ? fmt(liq,pair.decimals) : "—"} accent="text-amber-300"/>
          <Metric label="Margin required" value={`$${fmt(m)}`}/>
        </div>
        {blocked && existing && <p className="text-[11px] text-amber-300 bg-amber-400/[0.07] border border-amber-400/20 rounded-md p-2">You already hold {existing.side} {pair.name}. Close or reverse it from Positions first.</p>}
        {err && <p className="text-[11px] text-[#F08A9A] bg-red-400/[0.07] border border-red-400/20 rounded-md p-2">{err}</p>}
        <button type="button" onClick={submit} disabled={!valid || (orderType==="LIMIT" && !(Number(limitPrice)>0))} className={`w-full min-h-[50px] rounded-lg font-semibold text-[14px] transition disabled:opacity-35 disabled:cursor-not-allowed ${isLong?"bg-[#55D69B] hover:bg-[#65E2A8] text-[#07150F]":"bg-[#E56F83] hover:bg-[#EE8294] text-[#1B080D]"}`}>{orderType==="LIMIT"?"Place Limit":existing&&existing.side===side?"Add to": "Open"} {isLong?"Long":"Short"} {pair.name}</button>
        <p className="text-center text-[9px] text-zinc-600">Paper execution · no real funds are used</p>
      </div>
    </aside>
  );
}
