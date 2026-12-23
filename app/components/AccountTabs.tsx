"use client";

import React, { useState } from "react";
import PositionsPanel from "./PositionsPanel";
import { PendingOrder, Position, Trade, fmt } from "../lib/trading";
import type { Prices } from "../hooks/useLivePrices";

type Props = {
  positions: Position[];
  history: Trade[];
  orders: PendingOrder[];
  prices: Prices;
  balance: number;
  equity: number;
  onClose: (id: number) => void;
  onReverse: (id: number) => void;
  onEdit: (id: number, tp: number | null, sl: number | null) => string | null;
  onCancelOrder: (id: number) => void;
  onSelectPair: (pair: string) => void;
};

const tabs = ["Balances", "Positions", "Outcomes", "Open Orders", "TWAP", "Trade History", "Funding History", "Order History"];

export default function AccountTabs(props: Props) {
  const [tab, setTab] = useState("Positions");
  const [notice, setNotice] = useState("");
  const button = (name: string) => `shrink-0 px-1 pb-3 text-[11px] sm:text-[12px] capitalize border-b-2 transition ${tab === name ? "border-violet-400 text-violet-200" : "border-transparent text-zinc-500 hover:text-zinc-200"}`;
  return (
    <section className="bg-[#100D19] border border-white/[0.07] rounded-lg p-3 sm:p-4">
      <div className="overflow-x-auto [scrollbar-width:none] border-b border-white/[0.07]">
        <div className="flex min-w-max gap-5">
          {tabs.map((name) => <button key={name} onClick={() => { setTab(name); setNotice(""); }} className={button(name)}>{name === "Positions" ? `Positions ${props.positions.length}` : name === "Open Orders" ? `Open Orders ${props.orders.length}` : name}</button>)}
        </div>
      </div>
      <div className="pt-3">
        {tab === "Balances" ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-2">
            {[[ "Available Balance", `$${fmt(props.balance)}` ], [ "Account Equity", `$${fmt(props.equity)}` ], [ "Open Positions", String(props.positions.length) ], [ "Open Orders", String(props.orders.length) ]].map(([label, value]) => <div key={label}><p className="text-[10px] text-zinc-500">{label}</p><p className="text-[13px] font-mono text-zinc-100 mt-1">{value}</p></div>)}
          </div>
        ) : tab === "Positions" ? (
          <PositionsPanel positions={props.positions} history={[]} prices={props.prices} balance={props.balance} onClose={props.onClose} onReverse={props.onReverse} onEdit={props.onEdit} onSelectPair={props.onSelectPair} />
        ) : tab === "Outcomes" || tab === "Trade History" ? (
          <PositionsPanel positions={[]} history={props.history} prices={props.prices} balance={props.balance} onClose={props.onClose} onReverse={props.onReverse} onEdit={props.onEdit} onSelectPair={props.onSelectPair} />
        ) : tab === "Open Orders" ? (
          props.orders.length ? <div className="space-y-2">{props.orders.map((o) => (
            <div key={o.id} className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-center border border-white/[0.06] rounded-md bg-black/20 p-3 text-[11px]">
              <div><p className="font-semibold text-zinc-100">{o.pair}-USD</p><p className={o.side === "LONG" ? "text-[#55D6A0]" : "text-[#F08A9A]"}>{o.side} · LIMIT</p></div>
              <div><p className="text-zinc-500">Limit Price</p><p className="font-mono">{fmt(o.limitPrice)}</p></div>
              <div><p className="text-zinc-500">Margin</p><p className="font-mono">${fmt(o.margin)}</p></div>
              <div><p className="text-zinc-500">Leverage</p><p className="font-mono">{o.lev}x</p></div>
              <div><p className="text-zinc-500">Position Value</p><p className="font-mono">${fmt(o.margin * o.lev)}</p></div>
              <button onClick={() => props.onCancelOrder(o.id)} className="rounded border border-white/10 px-3 py-2 text-zinc-300 hover:text-red-300 hover:border-red-400/30">Cancel</button>
            </div>
          ))}</div> : <p className="text-center text-[12px] text-zinc-500 py-8">No open orders.</p>
        ) : (
          <p className="text-center text-[12px] text-zinc-500 py-8">{tab === "TWAP" ? "TWAP execution is not implemented yet." : tab === "Funding History" ? "Funding is not tracked in this demo yet." : "Order event history is not tracked yet."}</p>
        )}
      </div>
    </section>
  );
}
