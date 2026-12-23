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
    <aside className="bg-[#100D19] border border-white/[0.08] rounded-lg overflow-hidden">
      <div className="px-4 pt-4 pb-3 border-b border-white/[0.07]">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-[13px] font-semibold tracking-wide text-[#F4F1FA]">Place Order</h3>
            <p className="text-[10px] text-zinc-500 mt-0.5">{pair.name}-USD Perpetual</p>
          </div>
          <span className="text-[10px] font-medium text-violet-300 bg-violet-400/10 border border-violet-400/20 px-2 py-1 rounded">PAPER</span>
        </div>
        <div className="grid grid-cols-2 gap-2 mt-4">
          <button type="button" onClick={() => setMarginMode("CROSS")} className={`rounded-md border px-3 py-2 text-left transition ${marginMode === "CROSS" ? "border-violet-400/50 bg-violet-400/10" : "border-white/[0.08] bg-[#0B0911] hover:border-white/20"}`}>
            <span className="block text-[9px] uppercase tracking-wider text-zinc-500">Margin mode</span>
            <span className={`text-[12px] font-semibold ${marginMode === "CROSS" ? "text-violet-200" : "text-zinc-300"}`}>Cross</span>
          </button>
          <button type="button" onClick={() => setMarginMode("ISOLATED")} className={`rounded-md border px-3 py-2 text-left transition ${marginMode === "ISOLATED" ? "border-violet-400/50 bg-violet-400/10" : "border-white/[0.08] bg-[#0B0911] hover:border-white/20"}`}>
            <span className="block text-[9px] uppercase tracking-wider text-zinc-500">Margin mode</span>
            <span className={`text-[12px] font-semibold ${marginMode === "ISOLATED" ? "text-violet-200" : "text-zinc-300"}`}>Isolated</span>
          </button>
        </div>
        <div className="flex items-center justify-between mt-3">
          <span className={muted}>Leverage</span>
          <button type="button" onClick={() => setLevEditing((v) => !v)} className="flex items-center gap-2 rounded-md border border-violet-400/25 bg-violet-400/[0.07] px-3 py-1.5 text-[12px] font-mono font-semibold text-violet-200">
            {L}x <span className="font-sans text-[10px] text-violet-300/70">{levEditing ? "Done" : "Edit"}</span>
          </button>
        </div>
        {levEditing && (
          <div className="mt-2 rounded-md border border-white/[0.07] bg-[#0B0911] p-3">
            <div className="flex items-center gap-2">
              <input type="number" inputMode="numeric" min={1} max={pair.maxLev} step={1} value={L} onChange={(e) => setLev(Math.max(1, Math.min(pair.maxLev, Math.round(Number(e.target.value) || 1))))} className="w-20 bg-transparent border border-white/10 rounded px-2 py-1.5 text-[13px] font-mono text-violet-100 focus:outline-none focus:border-violet-400/60" />
              <span className="text-[11px] text-zinc-500">x leverage · max {pair.maxLev}x</span>
            </div>
            <input type="range" min={1} max={pair.maxLev} step={1} value={L} onChange={(e) => setLev(Number(e.target.value))} className="w-full accent-[#8B5CF6] h-1 mt-3 cursor-pointer" />
            <div className="flex justify-between mt-1.5">
              {[1, 5, 10, 20, pair.maxLev].filter((x, i, a) => a.indexOf(x) === i).map((x) => (
                <button key={x} type="button" onClick={() => setLev(x)} className={`text-[10px] font-mono px-1.5 py-1 rounded ${L === x ? "text-violet-200 bg-violet-400/15" : "text-zinc-500 hover:text-zinc-200"}`}>{x}x</button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="p-4 space-y-4">
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] text-zinc-400 font-medium">Order type</span>
          </div>
          <div className="grid grid-cols-2 gap-1 rounded-md bg-[#0B0911] p-1 border border-white/[0.06] mb-3">
            {(["MARKET", "LIMIT"] as const).map((t) => (
              <button key={t} type="button" onClick={() => setOrderType(t)} className={`py-2 rounded text-[11px] font-semibold transition ${orderType === t ? "bg-violet-400/15 text-violet-200 border border-violet-400/30" : "text-zinc-500 hover:text-zinc-200"}`}>{t === "MARKET" ? "Market" : "Limit"}</button>
            ))}
          </div>
          {orderType === "LIMIT" && (
            <div className="mb-3">
              <label className="block text-[10px] text-zinc-500 mb-1.5">Limit price</label>
              <input type="number" inputMode="decimal" placeholder="Enter limit price" value={limitPrice} onChange={(e) => setLimitPrice(e.target.value)} className={field} />
              <p className="text-[10px] text-zinc-600 mt-1">Order stays open until price reaches your limit or you cancel it.</p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-1 rounded-md bg-[#0B0911] p-1 border border-white/[0.06]">
            <button type="button" onClick={() => { setSide("LONG"); setErr(""); }} className={`py-2.5 rounded text-[12px] font-semibold transition ${isLong ? "bg-[#123A2C] text-[#55D6A0] border border-[#23664B]" : "text-zinc-500 hover:text-zinc-200"}`}>
              Buy / Long
            </button>
            <button type="button" onClick={() => { setSide("SHORT"); setErr(""); }} className={`py-2.5 rounded text-[12px] font-semibold transition ${!isLong ? "bg-[#3B1B27] text-[#F08A9A] border border-[#713044]" : "text-zinc-500 hover:text-zinc-200"}`}>
              Sell / Short
            </button>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-[11px] text-zinc-400 font-medium">Size</label>
            <span className="text-[10px] text-zinc-500">Available <span className="font-mono text-zinc-300">${fmt(balance)} USD</span></span>
          </div>
          <div className="relative">
            <input type="number" inputMode="decimal" value={margin} onChange={(e) => setMargin(e.target.value)} className={field} placeholder="0.00" />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-zinc-500">USD</span>
          </div>
          <input type="range" min={0} max={Math.max(balance, 1)} step={Math.max(balance / 1000, 0.01)} value={Math.min(m, Math.max(balance, 1))} onChange={(e) => setMargin(e.target.value)} className="w-full accent-[#8B5CF6] h-1 mt-3 cursor-pointer" />
          <div className="flex items-center justify-between mt-1 text-[9px] text-zinc-600">
            <span>$0</span><span>100% · ${fmt(balance)}</span>
          </div>
          <div className="flex items-center gap-1.5 mt-2">
            {[25, 50, 75, 100].map((pct) => (
              <button key={pct} type="button" onClick={() => setMargin(String(Math.floor(balance * pct) / 100))} className="flex-1 py-1.5 rounded border border-white/[0.07] bg-white/[0.025] text-[10px] font-mono text-zinc-400 hover:text-violet-200 hover:border-violet-400/30 transition">{pct}%</button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[10px] text-zinc-500 mb-1.5">Take Profit <span className="text-zinc-600">· optional</span></label>
            <input type="number" inputMode="decimal" placeholder="Trigger price" value={tp} onChange={(e) => setTp(e.target.value)} className={field + " !py-2.5 !text-[11px]"} />
            {tpRoe !== null && <p className={`text-[10px] mt-1 font-mono ${tpRoe >= 0 ? "text-[#55D6A0]" : "text-[#F08A9A]"}`}>{tpRoe >= 0 ? "+" : ""}{fmt(tpRoe, 1)}% ROE</p>}
          </div>
          <div>
            <label className="block text-[10px] text-zinc-500 mb-1.5">Stop Loss <span className="text-zinc-600">· optional</span></label>
            <input type="number" inputMode="decimal" placeholder="Trigger price" value={sl} onChange={(e) => setSl(e.target.value)} className={field + " !py-2.5 !text-[11px]"} />
            {slRoe !== null && <p className={`text-[10px] mt-1 font-mono ${slRoe >= 0 ? "text-[#55D6A0]" : "text-[#F08A9A]"}`}>{slRoe >= 0 ? "+" : ""}{fmt(slRoe, 1)}% ROE</p>}
          </div>
        </div>

        <div className="border-t border-white/[0.07] pt-3">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Order summary</span>
            <span className="text-[10px] text-zinc-600">Estimates</span>
          </div>
          <Metric label="Mark price" value={mark ? `$${fmt(mark, pair.decimals)}` : "—"} />
          <Metric label="Position value" value={`$${fmt(m * L)}`} />
          <Metric label="Margin required" value={`$${fmt(m)}`} />
          <Metric label="Est. liquidation price" value={liq ? `$${fmt(liq, pair.decimals)}` : "—"} accent="text-amber-300" />
        </div>

        {blocked && existing && <p className="text-[11px] text-amber-300 bg-amber-400/[0.07] border border-amber-400/20 rounded-md p-2">You already hold {existing.side} {pair.name}. Close or reverse it from Positions first.</p>}
        {err && <p className="text-[11px] text-[#F08A9A] bg-red-400/[0.07] border border-red-400/20 rounded-md p-2">{err}</p>}

        <button type="button" onClick={submit} disabled={!valid || (orderType === "LIMIT" && !(Number(limitPrice) > 0))} className={`w-full min-h-[46px] rounded-md border font-semibold text-[13px] tracking-wide transition flex items-center justify-center gap-2 disabled:opacity-35 disabled:cursor-not-allowed ${isLong ? "bg-[#174B38] hover:bg-[#1B6046] border-[#286E51] text-[#70E0B1]" : "bg-[#4A202D] hover:bg-[#612637] border-[#793548] text-[#F3A0AD]"}`}>
          <span>{orderType === "LIMIT" ? "Place Limit" : existing && existing.side === side ? "Add to" : "Open"} {isLong ? "Long" : "Short"} {pair.name}</span>
          <span aria-hidden="true" className="text-base leading-none">{isLong ? "↗" : "↘"}</span>
        </button>
        <p className="text-center text-[9px] text-zinc-600">{orderType === "LIMIT" ? "Limit order reserves margin until filled or cancelled." : "Paper execution · No real funds are used"}</p>
      </div>
    </aside>
  );
}
