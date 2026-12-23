"use client";

import React, { useState } from "react";
import TradingViewWidget from "./TradingViewWidget";
import OrderPanel from "./OrderPanel";
import AccountTabs from "./AccountTabs";
import { useTrading } from "../context/TradingContext";
import { PAIRS, fmt } from "../lib/trading";

const G = "text-[#4ade80]";
const R = "text-[#f87171]";

export default function TradeApp() {
  const {
    prices,
    status,
    acct,
    upnl,
    equity,
    toast,
    openPosition,
    closePosition,
    cancelOrder,
    reversePosition,
    editTpSl,
    resetDemo,
  } = useTrading();

  const [sel, setSel] = useState("BTC");
  const [pairSearch, setPairSearch] = useState("");
  const [pairMenuOpen, setPairMenuOpen] = useState(false);

  // Only show markets that actually arrive in the live Hyperliquid price feed.
  const availablePairs = status === "live" ? PAIRS.filter((p) => !!prices[p.name]) : PAIRS;
  const shownPairs = availablePairs.filter((p) => p.name.toLowerCase().includes(pairSearch.trim().toLowerCase()));
  const pair = availablePairs.find((p) => p.name === sel) ?? availablePairs[0] ?? PAIRS[0];
  const tick = prices[pair.name];
  const mark = tick ? tick.price : null;
  const chg = tick ? ((tick.price - tick.open) / tick.open) * 100 : 0;

  return (
    <main className="p-3 max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-3">
      <section className="lg:col-span-2 bg-[#100D19] border border-white/[0.06] rounded-xl p-4">
        <div className="relative mb-3">
          <button
            type="button"
            onClick={() => { setPairMenuOpen((v) => !v); setPairSearch(""); }}
            aria-expanded={pairMenuOpen}
            className="w-full flex items-center justify-between rounded-xl border border-white/[0.09] bg-[#0B0911] px-3.5 py-3 text-left hover:border-violet-400/40 transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-9 w-9 shrink-0 rounded-full bg-violet-400/15 text-violet-200 grid place-items-center text-[11px] font-bold">{pair.name.slice(0,3)}</div>
              <div className="min-w-0">
                <div className="flex items-center gap-2"><span className="text-[14px] font-semibold text-zinc-100">{pair.name}/USD</span><span className="text-[9px] rounded bg-white/[0.06] px-1.5 py-0.5 text-zinc-400">PERP</span></div>
                <span className="text-[10px] text-zinc-500">Select market</span>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className={`text-[12px] font-mono ${chg >= 0 ? G : R}`}>{tick ? `${chg >= 0 ? "+" : ""}${chg.toFixed(2)}%` : "—"}</span>
              <span className={`text-zinc-500 text-lg transition-transform ${pairMenuOpen ? "rotate-180" : ""}`}>⌄</span>
            </div>
          </button>
          {pairMenuOpen && (
            <div className="absolute z-40 top-full left-0 right-0 mt-2 max-h-[min(65vh,460px)] overflow-hidden rounded-xl border border-white/[0.1] bg-[#171321] shadow-2xl">
              <div className="p-3 border-b border-white/[0.07]">
                <input autoFocus value={pairSearch} onChange={(e) => setPairSearch(e.target.value)} placeholder="Search markets..." className="w-full rounded-lg border border-white/[0.09] bg-[#0B0911] px-3 py-2.5 text-[12px] text-white outline-none focus:border-violet-400/50"/>
                <div className="mt-2 flex justify-between text-[9px] uppercase tracking-wider text-zinc-600"><span>Market</span><span>24h change</span></div>
              </div>
              <div className="max-h-[min(52vh,360px)] overflow-y-auto p-1.5">
                {shownPairs.map((p) => {
                  const t = prices[p.name];
                  const change = t ? ((t.price - t.open) / t.open) * 100 : null;
                  return <button key={p.name} type="button" onClick={() => { setSel(p.name); setPairMenuOpen(false); setPairSearch(""); }} className={`w-full flex items-center justify-between rounded-lg px-3 py-3 text-left transition ${sel === p.name ? "bg-violet-400/12 border border-violet-400/20" : "border border-transparent hover:bg-white/[0.04]"}`}>
                    <div className="flex items-center gap-3"><div className="h-8 w-8 rounded-full bg-white/[0.05] grid place-items-center text-[9px] font-bold text-zinc-300">{p.name.slice(0,3)}</div><div><div className="text-[12px] font-semibold text-zinc-100">{p.name}/USD</div><div className="text-[9px] text-zinc-500">Perpetual</div></div></div>
                    <div className="text-right"><div className="text-[11px] font-mono text-zinc-200">{t ? fmt(t.price,p.decimals) : "—"}</div><div className={`text-[10px] font-mono ${change === null ? "text-zinc-500" : change >= 0 ? G : R}`}>{change === null ? "—" : `${change >= 0 ? "+" : ""}${change.toFixed(2)}%`}</div></div>
                  </button>;
                })}
                {shownPairs.length === 0 && <p className="px-3 py-8 text-center text-[11px] text-zinc-500">No markets found</p>}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-end justify-between mb-3">
          <div>
            <h2 className="text-[16px] font-semibold">
              {pair.name}/USD{" "}
              <span className="text-[10px] px-1.5 py-0.5 bg-white/[0.06] text-zinc-400 rounded font-medium align-middle">
                PERP
              </span>
            </h2>
            <p className="text-[11px] text-zinc-500 mt-0.5 flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${status === "live" ? "bg-[#4ade80]" : "bg-[#facc15]"}`}
              />
              {status === "live" ? "Hexagonal Testnet · Live" : "Connecting to Hexagonal Testnet..."}
            </p>
          </div>
          <div className="text-right">
            <p className={`text-2xl font-mono font-semibold tabular-nums ${chg >= 0 ? G : R}`}>
              {tick ? `$${fmt(tick.price, pair.decimals)}` : "—"}
            </p>
            <p className={`text-[11px] font-mono ${chg >= 0 ? G : R}`}>
              {chg >= 0 ? "+" : ""}
              {chg.toFixed(2)}% 24h
            </p>
          </div>
        </div>

        <div className="h-[340px] rounded-lg border border-white/[0.06] overflow-hidden bg-black/30">
          <TradingViewWidget symbol={pair.tv} />
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {[
            ["Balance", `$${fmt(acct.balance)}`, ""],
            ["Equity", `$${fmt(equity)}`, ""],
            ["uPnL", `${upnl >= 0 ? "+" : ""}${fmt(upnl)}`, upnl >= 0 ? G : R],
          ].map(([k, v, c]) => (
            <div key={k} className="bg-black/30 border border-white/[0.06] rounded-lg p-2.5">
              <p className="text-[10px] text-zinc-500">{k}</p>
              <p className={`font-mono text-[13px] font-semibold tabular-nums ${c}`}>{v}</p>
            </div>
          ))}
        </div>
      </section>

      <OrderPanel
        key={sel}
        pair={pair}
        mark={mark}
        balance={acct.balance}
        existing={acct.positions.find((p) => p.pair === sel)}
        onOpen={(o) => openPosition(sel, mark, o)}
      />

      <div className="lg:col-span-3">
        <AccountTabs
          positions={acct.positions}
          history={acct.history}
          orders={acct.orders || []}
          prices={prices}
          balance={acct.balance}
          equity={equity}
          onClose={closePosition}
          onReverse={reversePosition}
          onEdit={editTpSl}
          onCancelOrder={cancelOrder}
          onSelectPair={(name) => { setSel(name); window.scrollTo({ top: 0, behavior: "smooth" }); }}
        />
        <button onClick={resetDemo} className="mt-3 text-[11px] text-zinc-600 hover:text-zinc-300">
          Reset demo
        </button>
      </div>

      {toast && (
        <div role="status" className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[200] w-[min(92vw,420px)] rounded-xl border border-violet-300/30 bg-[#171321] p-4 text-zinc-100 shadow-2xl shadow-black/50">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 h-8 w-8 shrink-0 rounded-full bg-violet-400/15 text-violet-200 grid place-items-center">✓</div>
            <div className="min-w-0"><p className="text-[10px] uppercase tracking-wider font-semibold text-violet-300">Trading update</p><p className="mt-1 text-[12px] leading-relaxed font-medium">{toast}</p></div>
          </div>
        </div>
      )}
    </main>
  );
                    }
