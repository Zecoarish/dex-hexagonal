"use client";

import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { useLivePrices, Prices } from "../hooks/useLivePrices";
import {
  EquityPoint,
  SAMPLE_EVERY_MS,
  compactHistory,
  loadHistory,
  saveHistory,
} from "../lib/equityHistory";
import {
  Acct,
  OpenOrder,
  PendingOrder,
  Position,
  START_BALANCE,
  Trade,
  liqPrice,
  pnlOf,
  settle,
} from "../lib/trading";

const LEGACY_KEY = "hexagonal_demo_v1";
const EMPTY: Acct = { balance: START_BALANCE, positions: [], history: [], orders: [] };

export type { EquityPoint };

type Ctx = {
  prices: Prices;
  status: string;
  acct: Acct;
  loaded: boolean;
  used: number;
  upnl: number;
  equity: number;
  equityHistory: EquityPoint[];
  toast: string;
  openPosition: (pair: string, mark: number | null, o: OpenOrder) => string | null;
  closePosition: (id: number) => void;
  cancelOrder: (id: number) => void;
  reversePosition: (id: number) => void;
  editTpSl: (id: number, tp: number | null, sl: number | null) => string | null;
  resetDemo: () => void;
};

const TradingCtx = createContext<Ctx | null>(null);

export function TradingProvider({
  children,
  userKey,
}: {
  children: React.ReactNode;
  userKey: string;
}) {
  // Each account gets its own saved data.
  const KEY = `${LEGACY_KEY}:${userKey.toLowerCase()}`;
  const EQ_KEY = `${KEY}:equity`;

  const { prices, status } = useLivePrices();
  const [acct, setAcct] = useState<Acct>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [toast, setToast] = useState("");
  const [equityHistory, setEquityHistory] = useState<EquityPoint[]>([]);
  const lastId = useRef<number | null>(null);
  const lastSample = useRef(0);

  useEffect(() => {
    let active = true;
    const restore = async () => {
      let localAcct: Acct | null = null;
      let localEquity: EquityPoint[] = [];
      try {
        let raw = localStorage.getItem(KEY);
        if (!raw) {
          const legacy = localStorage.getItem(LEGACY_KEY);
          if (legacy) {
            raw = legacy;
            localStorage.setItem(KEY, legacy);
            localStorage.removeItem(LEGACY_KEY);
          }
        }
        if (raw) localAcct = JSON.parse(raw) as Acct;
        localEquity = loadHistory(EQ_KEY);
      } catch {}
      try {
        const res = await fetch("/api/trading/account", { cache: "no-store", credentials: "include" });
        if (res.ok) {
          const data = await res.json();
          if (!active) return;
          if (data.exists && data.account) {
            const saved = data.account as Acct;
            saved.orders = Array.isArray(saved.orders) ? saved.orders : [];
            saved.positions = (saved.positions || []).map((p) => ({ marginMode: "ISOLATED", ...p }));
            setAcct(saved);
            const history = Array.isArray(data.equityHistory) ? data.equityHistory : [];
            setEquityHistory(history);
            lastId.current = saved.history?.[0]?.id ?? null;
            try { localStorage.setItem(KEY, JSON.stringify(saved)); saveHistory(EQ_KEY, history); } catch {}
          } else {
            const seed = localAcct ?? EMPTY;
            setAcct(seed);
            setEquityHistory(localEquity);
            lastId.current = seed.history?.[0]?.id ?? null;
            await fetch("/api/trading/account", {
              method: "POST", headers: { "Content-Type": "application/json" },
              credentials: "include",
              body: JSON.stringify({ account: seed, equityHistory: localEquity }),
            });
          }
        } else {
          if (localAcct) {
            localAcct.orders = Array.isArray(localAcct.orders) ? localAcct.orders : [];
            localAcct.positions = (localAcct.positions || []).map((p) => ({ marginMode: "ISOLATED", ...p }));
            setAcct(localAcct); lastId.current = localAcct.history?.[0]?.id ?? null;
          }
          setEquityHistory(localEquity);
        }
      } catch {
        if (localAcct) {
          localAcct.orders = Array.isArray(localAcct.orders) ? localAcct.orders : [];
          localAcct.positions = (localAcct.positions || []).map((p) => ({ marginMode: "ISOLATED", ...p }));
          setAcct(localAcct); lastId.current = localAcct.history?.[0]?.id ?? null;
        }
        setEquityHistory(localEquity);
      } finally {
        if (active) setLoaded(true);
      }
    };
    void restore();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(KEY, JSON.stringify(acct)); } catch {}
    const timer = setTimeout(() => {
      void fetch("/api/trading/account", {
        method: "POST", headers: { "Content-Type": "application/json" },
        credentials: "include", keepalive: true,
        body: JSON.stringify({ account: acct, equityHistory }),
      }).catch((error) => console.error("Manual account sync failed:", error));
    }, 500);
    return () => clearTimeout(timer);
  }, [acct, equityHistory, loaded]);

  useEffect(() => {
    if (!loaded) return;
    setAcct((a) => {
      let next = a;
      for (const order of a.orders || []) {
        const tick = prices[order.pair];
        if (!tick) continue;
        const triggered = order.side === "LONG" ? tick.price <= order.limitPrice : tick.price >= order.limitPrice;
        if (!triggered) continue;
        const existing = next.positions.find((p) => p.pair === order.pair);
        if (existing && existing.side !== order.side) continue;
        const qty = (order.margin * order.lev) / order.limitPrice;
        const entry = existing ? (existing.entry * existing.qty + order.limitPrice * qty) / (existing.qty + qty) : order.limitPrice;
        const position: Position = existing ? {
          ...existing, qty: existing.qty + qty, entry, margin: existing.margin + order.margin,
          lev: ((existing.qty + qty) * entry) / (existing.margin + order.margin),
          tp: order.tp ?? existing.tp, sl: order.sl ?? existing.sl, marginMode: order.marginMode,
        } : {
          id: order.id, pair: order.pair, side: order.side, entry, qty,
          margin: order.margin, lev: order.lev, tp: order.tp, sl: order.sl, marginMode: order.marginMode,
        };
        next = { ...next, positions: existing ? next.positions.map((p) => p.id === existing.id ? position : p) : [position, ...next.positions], orders: next.orders.filter((x) => x.id !== order.id) };
        setToast(`LIMIT FILLED · ${order.pair} ${order.side} · ${order.lev}x · $ ${order.margin.toFixed(2)} margin · Entry ${order.limitPrice}`);
      }
      for (const p of next.positions) {
        const t = prices[p.pair];
        if (!t) continue;
        const px = t.price;
        const long = p.side === "LONG";
        const liq = liqPrice(p, next.balance);
        if (long ? px <= liq : px >= liq) next = settle(next, p.id, liq, "Liquidated");
        else if (p.sl && (long ? px <= p.sl : px >= p.sl)) next = settle(next, p.id, p.sl, "Stop Loss");
        else if (p.tp && (long ? px >= p.tp : px <= p.tp)) next = settle(next, p.id, p.tp, "Take Profit");
      }
      return next;
    });
  }, [prices, loaded]);

  useEffect(() => {
    const h = acct.history[0];
    if (!loaded || !h || h.id === lastId.current) return;
    lastId.current = h.id;
    setToast(`${h.pair} ${h.side} closed (${h.reason}): ${h.pnl >= 0 ? "+" : ""}$${h.pnl.toFixed(2)}`);
    const t = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(t);
  }, [acct.history, loaded]);

  const used = acct.positions.reduce((s, p) => s + p.margin, 0) + (acct.orders || []).reduce((s, o) => s + o.margin, 0);
  const upnl = acct.positions.reduce((s, p) => s + pnlOf(p, prices[p.pair]?.price ?? p.entry), 0);
  const equity = acct.balance + used + upnl;

  // Long-term equity log for the portfolio chart: 1 sample / minute, compacted as it ages.
  const equityRef = useRef(equity);
  equityRef.current = equity;

  useEffect(() => {
    if (!loaded) return;
    const sample = () => {
      const now = Date.now();
      if (now - lastSample.current < SAMPLE_EVERY_MS - 1000) return;
      lastSample.current = now;
      setEquityHistory((h) => {
        const next = compactHistory([...h, { t: now, equity: Number(equityRef.current.toFixed(2)) }], now);
        saveHistory(EQ_KEY, next);
        return next;
      });
    };
    sample();
    const id = setInterval(sample, SAMPLE_EVERY_MS);
    const onHide = () => document.visibilityState === "hidden" && sample();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onHide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const openPosition = (pair: string, mark: number | null, o: OpenOrder): string | null => {
    if (mark === null) return "Price feed not ready yet, please wait a moment.";
    if (!(o.margin >= 10)) return "Minimum margin is $10.";
    if (o.margin > acct.balance) return "Insufficient balance.";
    const long = o.side === "LONG";
    if (o.tp !== null && (long ? o.tp <= mark : o.tp >= mark))
      return `Take Profit must be ${long ? "above" : "below"} the current price.`;
    if (o.sl !== null && (long ? o.sl >= mark : o.sl <= mark))
      return `Stop Loss must be ${long ? "below" : "above"} the current price.`;
    const cur = acct.positions.find((p) => p.pair === pair);
    if (cur && cur.side !== o.side) return `You already hold ${cur.side} ${pair}. Close or Reverse it first.`;

    if (o.type === "LIMIT") {
      if (!o.limitPrice || o.limitPrice <= 0) return "Enter a valid limit price.";
      if (o.margin < 10) return "Minimum margin is $10.";
      const pending: PendingOrder = {
        id: Date.now(), pair, side: o.side, type: "LIMIT", limitPrice: o.limitPrice,
        margin: o.margin, lev: o.lev, tp: o.tp, sl: o.sl, marginMode: o.marginMode, createdAt: Date.now(),
      };
      setAcct((a) => {
        if (o.margin > a.balance) return a;
        return { ...a, balance: a.balance - o.margin, orders: [pending, ...a.orders] };
      });
      setToast(`LIMIT ORDER PLACED · ${pair} ${o.side} · ${o.lev}x · ${o.margin.toFixed(2)} margin · Limit ${o.limitPrice}`);
      return null;
    }
    const add = (o.margin * o.lev) / mark;
    setAcct((a) => {
      const c = a.positions.find((p) => p.pair === pair);
      let np: Position;
      if (c) {
        const qty = c.qty + add;
        const entry = (c.entry * c.qty + mark * add) / qty;
        const margin = c.margin + o.margin;
        np = {
          ...c,
          qty,
          entry,
          margin,
          lev: (qty * entry) / margin,
          tp: o.tp ?? c.tp,
          sl: o.sl ?? c.sl,
          marginMode: o.marginMode,
        };
      } else {
        np = {
          id: Date.now(),
          pair,
          side: o.side,
          entry: mark,
          qty: add,
          margin: o.margin,
          lev: o.lev,
          tp: o.tp,
          sl: o.sl,
          marginMode: o.marginMode,
        };
      }
      return {
        ...a,
        balance: a.balance - o.margin,
        positions: c ? a.positions.map((p) => (p.pair === pair ? np : p)) : [np, ...a.positions],
      };
    });
    setToast(`ORDER EXECUTED · ${pair} ${o.side} · ${o.lev}x · ${o.margin.toFixed(2)} margin · Entry ${mark}`);
    return null;
  };

  const cancelOrder = (id: number) => {
    setAcct((a) => {
      const order = a.orders.find((x) => x.id === id);
      if (!order) return a;
      return { ...a, balance: a.balance + order.margin, orders: a.orders.filter((x) => x.id !== id) };
    });
  };

  const closePosition = (id: number) => {
    const p = acct.positions.find((x) => x.id === id);
    const t = p && prices[p.pair];
    if (!p || !t) return;
    setAcct((a) => settle(a, id, t.price, "Manual"));
  };

  const reversePosition = (id: number) => {
    const p = acct.positions.find((x) => x.id === id);
    const t = p && prices[p.pair];
    if (!p || !t) return;
    setAcct((a) => {
      const done = settle(a, id, t.price, "Reverse");
      const side = p.side === "LONG" ? "SHORT" : "LONG";
      const margin = Math.min((p.qty * t.price) / p.lev, done.balance);
      if (margin < 1) return done;
      const np: Position = {
        id: Date.now() + 1,
        pair: p.pair,
        side,
        entry: t.price,
        qty: (margin * p.lev) / t.price,
        margin,
        lev: p.lev,
        tp: null,
        sl: null,
        marginMode: p.marginMode,
      };
      return { ...done, balance: done.balance - margin, positions: [np, ...done.positions] };
    });
  };

  const editTpSl = (id: number, tp: number | null, sl: number | null): string | null => {
    const p = acct.positions.find((x) => x.id === id);
    const t = p && prices[p.pair];
    if (!p || !t) return "Price feed not ready yet.";
    const long = p.side === "LONG";
    if (tp !== null && (long ? tp <= t.price : tp >= t.price))
      return `Take Profit must be ${long ? "above" : "below"} the current price.`;
    if (sl !== null && (long ? sl >= t.price : sl <= t.price))
      return `Stop Loss must be ${long ? "below" : "above"} the current price.`;
    setAcct((a) => ({ ...a, positions: a.positions.map((x) => (x.id === id ? { ...x, tp, sl } : x)) }));
    return null;
  };

  const resetDemo = () => {
    if (window.confirm("Reset demo balance to $10,000 and close all positions?")) {
      setAcct(EMPTY);
      setEquityHistory([]);
      saveHistory(EQ_KEY, []);
      lastSample.current = 0;
    }
  };

  return (
    <TradingCtx.Provider
      value={{
        prices,
        status,
        acct,
        loaded,
        used,
        upnl,
        equity,
        equityHistory,
        toast,
        openPosition,
        closePosition,
        cancelOrder,
        reversePosition,
        editTpSl,
        resetDemo,
      }}
    >
      {children}
    </TradingCtx.Provider>
  );
}

export function useTrading() {
  const ctx = useContext(TradingCtx);
  if (!ctx) throw new Error("useTrading must be used inside <TradingProvider>");
  return ctx;
          }
