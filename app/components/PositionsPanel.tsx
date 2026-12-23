"use client";

import React, { useState } from "react";
import { Share2 } from "lucide-react";
import ShareCard, { ShareData } from "./ShareCard";
import { Position, Trade, decOf, fmt, liqPrice, pnlOf } from "../lib/trading";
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
const btn = "text-[12px] py-2 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 font-medium";
const field =
  "w-full bg-black/40 border border-white/[0.08] rounded-lg px-3 py-2 text-[12px] font-mono text-white focus:outline-none focus:border-white/25";

function Cell({ k, v, cls = "" }: { k: string; v: string; cls?: string }) {
  return (
    <div>
      <p className="text-[10px] text-zinc-500">{k}</p>
      <p className={`text-[12px] font-mono tabular-nums ${cls}`}>{v}</p>
    </div>
  );
}

function PositionCard({
  p,
  mark,
  balance,
  onClose,
  onReverse,
  onEdit,
  onShare,
  onSelectPair,
}: {
  p: Position;
  mark: number | null;
  balance: number;
  onClose: (id: number) => void;
  onReverse: (id: number) => void;
  onEdit: (id: number, tp: number | null, sl: number | null) => string | null;
  onShare: (d: ShareData) => void;
  onSelectPair: (pair: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [tp, setTp] = useState(p.tp ? String(p.tp) : "");
  const [sl, setSl] = useState(p.sl ? String(p.sl) : "");
  const [err, setErr] = useState("");

  const d = decOf(p.pair);
  const price = mark ?? p.entry;
  const pnl = pnlOf(p, price);
  const roe = (pnl / p.margin) * 100;
  const profit = pnl >= 0;
  const long = p.side === "LONG";

  const save = () => {
    const e = onEdit(p.id, tp ? Number(tp) : null, sl ? Number(sl) : null);
    setErr(e ?? "");
    if (!e) setOpen(false);
  };

  return (
    <div className="border border-white/[0.06] rounded-lg p-3 bg-black/20">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => onSelectPair(p.pair)} className="text-[14px] font-semibold text-violet-200 hover:text-violet-100 hover:underline underline-offset-4">{p.pair}/USD ↗</button>
          <span
            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
              long ? "bg-[#22c55e]/15 text-[#4ade80]" : "bg-[#ef4444]/15 text-[#f87171]"
            }`}
          >
            {p.side} {Math.round(p.lev * 10) / 10}x
          </span>
          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-400">
            {p.marginMode === "CROSS" ? "Cross" : "Isolated"}
          </span>
        </div>
        <div className="text-right">
          <p className={`font-mono text-[14px] font-semibold tabular-nums ${profit ? G : R}`}>
            {profit ? "+" : ""}
            {fmt(pnl)}
          </p>
          <p className={`font-mono text-[11px] ${profit ? G : R}`}>
            {profit ? "+" : ""}
            {fmt(roe)}%
          </p>
        </div>
      </div>

      <div className="overflow-x-auto [scrollbar-width:none] mb-3">
        <div className="grid grid-cols-6 min-w-[470px] gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5">
          <Cell k="Leverage" v={`${fmt(p.lev,1)}x`} />
          <Cell k="Margin" v={`${fmt(p.margin)}`} />
          <Cell k="PnL" v={`${profit?"+":""}${fmt(pnl)}`} cls={profit?G:R} />
          <Cell k="ROI" v={`${profit?"+":""}${fmt(roe)}%`} cls={profit?G:R} />
          <Cell k="Take Profit" v={p.tp ? fmt(p.tp,d) : "—"} cls="text-[#55D6A0]" />
          <Cell k="Stop Loss" v={p.sl ? fmt(p.sl,d) : "—"} cls="text-[#F08A9A]" />
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2">
        <button onClick={() => setOpen(!open)} className={btn}>
          TP/SL
        </button>
        <button onClick={() => onReverse(p.id)} className={btn}>
          Reverse
        </button>
        <button onClick={() => onClose(p.id)} className={btn}>
          Close
        </button>
        <button
          onClick={() =>
            onShare({
              pair: p.pair,
              side: p.side,
              lev: p.lev,
              pnl,
              roe,
              entry: p.entry,
              mark: price,
              closed: false,
            })
          }
          aria-label="Share PnL card"
          className={`${btn} flex items-center justify-center gap-1`}
        >
          <Share2 size={12} />
          Share
        </button>
      </div>

      {open && (
        <div className="mt-3 pt-3 border-t border-white/[0.06] space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              inputMode="decimal"
              placeholder="TP price"
              value={tp}
              onChange={(e) => setTp(e.target.value)}
              className={field}
            />
            <input
              type="number"
              inputMode="decimal"
              placeholder="SL price"
              value={sl}
              onChange={(e) => setSl(e.target.value)}
              className={field}
            />
          </div>
          {err && <p className="text-[11px] text-[#f87171]">{err}</p>}
          <button onClick={save} className="w-full text-[12px] py-2 rounded-md bg-violet-400 text-[#100D19] font-semibold">
            Save
          </button>
        </div>
      )}
    </div>
  );
}

export default function PositionsPanel({ positions, history, prices, balance, onClose, onReverse, onEdit, onSelectPair }: Props) {
  const [tab, setTab] = useState<"pos" | "hist">("pos");
  const [share, setShare] = useState<ShareData | null>(null);

  const tabCls = (t: string) =>
    `pb-2 text-[13px] font-medium border-b-2 -mb-px ${
      tab === t ? "border-violet-400/50 text-violet-200" : "border-transparent text-zinc-500"
    }`;

  return (
    <div className="bg-[#100D19] border border-white/[0.06] rounded-xl p-4">
      <div className="flex gap-5 border-b border-white/[0.06] mb-3">
        <button onClick={() => setTab("pos")} className={tabCls("pos")}>
          Positions ({positions.length})
        </button>
        <button onClick={() => setTab("hist")} className={tabCls("hist")}>
          History
        </button>
      </div>

      {tab === "pos" ? (
        positions.length ? (
          <div className="grid gap-2 md:grid-cols-2">
            {positions.map((p) => (
              <PositionCard
                key={p.id}
                p={p}
                mark={prices[p.pair]?.price ?? null}
                balance={balance}
                onClose={onClose}
                onReverse={onReverse}
                onEdit={onEdit}
                onShare={setShare}
                onSelectPair={onSelectPair}
              />
            ))}
          </div>
        ) : (
          <p className="text-[12px] text-zinc-500 text-center py-6">No open positions yet.</p>
        )
      ) : history.length ? (
        <div>
          {history.map((h) => (
            <div
              key={h.id}
              className="flex items-center justify-between py-2 border-b border-white/[0.04] text-[12px]"
            >
              <div>
                <p>
                  <span className="font-semibold">{h.pair}</span>{" "}
                  <span className={h.side === "LONG" ? G : R}>{h.side}</span>{" "}
                  <span className="text-zinc-500">· {h.reason}</span>
                </p>
                <p className="text-[11px] text-zinc-500 font-mono">
                  {fmt(h.entry, decOf(h.pair))} → {fmt(h.exit, decOf(h.pair))}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className={`font-mono font-semibold ${h.pnl >= 0 ? G : R}`}>
                  {h.pnl >= 0 ? "+" : ""}
                  {fmt(h.pnl)}
                </span>
                <button
                  aria-label="Share PnL card"
                  onClick={() =>
                    setShare({
                      pair: h.pair,
                      side: h.side,
                      lev: h.lev ?? 1,
                      pnl: h.pnl,
                      roe: h.margin ? (h.pnl / h.margin) * 100 : null,
                      entry: h.entry,
                      mark: h.exit,
                      closed: true,
                    })
                  }
                  className="p-1.5 rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.08]"
                >
                  <Share2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[12px] text-zinc-500 text-center py-6">No trade history yet.</p>
      )}

      {share && <ShareCard data={share} onClose={() => setShare(null)} />}
    </div>
  );
            }
