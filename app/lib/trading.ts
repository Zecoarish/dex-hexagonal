export type Side = "LONG" | "SHORT";
export type MarginMode = "CROSS" | "ISOLATED";

export type Pair = { name: string; tv: string; maxLev: number; decimals: number };

export const PAIRS: Pair[] = [
  { name: "BTC", tv: "BINANCE:BTCUSDT.P", maxLev: 100, decimals: 1 },
  { name: "ETH", tv: "BINANCE:ETHUSDT.P", maxLev: 100, decimals: 2 },
  { name: "SOL", tv: "BINANCE:SOLUSDT.P", maxLev: 75, decimals: 2 },
  { name: "BNB", tv: "BINANCE:BNBUSDT.P", maxLev: 50, decimals: 2 },
  { name: "XRP", tv: "BINANCE:XRPUSDT.P", maxLev: 75, decimals: 4 },
  { name: "HYPE", tv: "BINANCE:HYPEUSDT.P", maxLev: 50, decimals: 3 },
  { name: "AAVE", tv: "BINANCE:AAVEUSDT.P", maxLev: 50, decimals: 2 },
  { name: "SUI", tv: "BINANCE:SUIUSDT.P", maxLev: 50, decimals: 4 },
  { name: "APT", tv: "BINANCE:APTUSDT.P", maxLev: 50, decimals: 3 },
  { name: "DOGE", tv: "BINANCE:DOGEUSDT.P", maxLev: 75, decimals: 5 },
  { name: "LINK", tv: "BINANCE:LINKUSDT.P", maxLev: 50, decimals: 3 },
  { name: "AVAX", tv: "BINANCE:AVAXUSDT.P", maxLev: 50, decimals: 3 },
  { name: "ADA", tv: "BINANCE:ADAUSDT.P", maxLev: 50, decimals: 5 },
  { name: "LTC", tv: "BINANCE:LTCUSDT.P", maxLev: 50, decimals: 2 },
  { name: "BCH", tv: "BINANCE:BCHUSDT.P", maxLev: 50, decimals: 2 },
  { name: "DOT", tv: "BINANCE:DOTUSDT.P", maxLev: 50, decimals: 3 },
  { name: "UNI", tv: "BINANCE:UNIUSDT.P", maxLev: 50, decimals: 3 },
  { name: "NEAR", tv: "BINANCE:NEARUSDT.P", maxLev: 50, decimals: 3 },
  { name: "OP", tv: "BINANCE:OPUSDT.P", maxLev: 50, decimals: 4 },
  { name: "ARB", tv: "BINANCE:ARBUSDT.P", maxLev: 50, decimals: 4 },
  { name: "INJ", tv: "BINANCE:INJUSDT.P", maxLev: 50, decimals: 3 },
  { name: "TIA", tv: "BINANCE:TIAUSDT.P", maxLev: 50, decimals: 4 },
  { name: "SEI", tv: "BINANCE:SEIUSDT.P", maxLev: 50, decimals: 4 },
  { name: "FIL", tv: "BINANCE:FILUSDT.P", maxLev: 50, decimals: 3 },
  { name: "ATOM", tv: "BINANCE:ATOMUSDT.P", maxLev: 50, decimals: 3 },
  { name: "WLD", tv: "BINANCE:WLDUSDT.P", maxLev: 50, decimals: 4 },
  { name: "FET", tv: "BINANCE:FETUSDT.P", maxLev: 50, decimals: 4 },
  { name: "TAO", tv: "BINANCE:TAOUSDT.P", maxLev: 50, decimals: 2 },
  { name: "ONDO", tv: "BINANCE:ONDOUSDT.P", maxLev: 50, decimals: 4 },
  { name: "PENDLE", tv: "BINANCE:PENDLEUSDT.P", maxLev: 50, decimals: 3 },
  { name: "ENA", tv: "BINANCE:ENAUSDT.P", maxLev: 50, decimals: 4 },
  { name: "JUP", tv: "BINANCE:JUPUSDT.P", maxLev: 50, decimals: 4 },
  { name: "WIF", tv: "BINANCE:WIFUSDT.P", maxLev: 50, decimals: 4 },
  { name: "PEPE", tv: "BINANCE:PEPEUSDT.P", maxLev: 75, decimals: 8 },
  { name: "BONK", tv: "BINANCE:BONKUSDT.P", maxLev: 50, decimals: 8 },
  { name: "LDO", tv: "BINANCE:LDOUSDT.P", maxLev: 50, decimals: 4 },
  { name: "CRV", tv: "BINANCE:CRVUSDT.P", maxLev: 50, decimals: 4 },
  { name: "ETC", tv: "BINANCE:ETCUSDT.P", maxLev: 50, decimals: 2 },
  { name: "RENDER", tv: "BINANCE:RENDERUSDT.P", maxLev: 50, decimals: 3 },
  { name: "POL", tv: "BINANCE:POLUSDT.P", maxLev: 50, decimals: 5 },
  { name: "STRK", tv: "BINANCE:STRKUSDT.P", maxLev: 50, decimals: 4 },
  { name: "ZEC", tv: "BINANCE:ZECUSDT.P", maxLev: 50, decimals: 2 },
  { name: "XMR", tv: "BINANCE:XMRUSDT.P", maxLev: 50, decimals: 2 },
  { name: "XLM", tv: "BINANCE:XLMUSDT.P", maxLev: 50, decimals: 5 },
  { name: "STX", tv: "BINANCE:STXUSDT.P", maxLev: 50, decimals: 4 },
  { name: "ZK", tv: "BINANCE:ZKUSDT.P", maxLev: 50, decimals: 5 },
  { name: "ZRO", tv: "BINANCE:ZROUSDT.P", maxLev: 50, decimals: 3 },
  { name: "FARTCOIN", tv: "BINANCE:FARTCOINUSDT.P", maxLev: 50, decimals: 4 },
  { name: "PUMP", tv: "BINANCE:PUMPUSDT.P", maxLev: 50, decimals: 6 },
  { name: "TRUMP", tv: "BINANCE:TRUMPUSDT.P", maxLev: 50, decimals: 3 },
];

export type Position = {
  id: number;
  pair: string;
  side: Side;
  entry: number;
  qty: number;
  margin: number;
  lev: number;
  tp: number | null;
  sl: number | null;
  marginMode: MarginMode;
};

export type Trade = {
  id: number;
  pair: string;
  side: Side;
  entry: number;
  exit: number;
  pnl: number;
  reason: string;
  margin?: number;
  lev?: number;
  closedAt?: number;
};

export type PendingOrder = { id: number; pair: string; side: Side; type: "LIMIT"; limitPrice: number; margin: number; lev: number; tp: number | null; sl: number | null; marginMode: MarginMode; createdAt: number };

export type Acct = { balance: number; positions: Position[]; history: Trade[]; orders: PendingOrder[] };

export type OpenOrder = {
  type: "MARKET" | "LIMIT";
  limitPrice: number | null;
  side: Side;
  margin: number;
  lev: number;
  tp: number | null;
  sl: number | null;
  marginMode: MarginMode;
};

export const START_BALANCE = 10000;
const MMR = 0.005;

export const fmt = (n: number, d = 2) =>
  n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

export const decOf = (name: string) => PAIRS.find((p) => p.name === name)?.decimals ?? 2;

export const pnlOf = (p: Position, mark: number) =>
  (mark - p.entry) * p.qty * (p.side === "LONG" ? 1 : -1);

// freeBalance is only used to widen the liquidation buffer for CROSS positions,
// which draw on the account's free balance in addition to their own margin.
export const liqPrice = (p: Position, freeBalance = 0) => {
  const buffer = p.marginMode === "CROSS" ? Math.max(freeBalance, 0) : 0;
  const notional = p.qty * p.entry;
  const m = notional > 0 ? Math.min((p.margin + buffer) / notional, 0.99) : 0;
  return p.side === "LONG" ? p.entry * (1 - m + MMR) : p.entry * (1 + m - MMR);
};

export const estLiq = (
  side: Side,
  price: number,
  lev: number,
  margin = 0,
  freeBalance = 0,
  mode: MarginMode = "ISOLATED"
) => {
  const notional = margin * lev;
  const buffer = mode === "CROSS" ? Math.max(freeBalance, 0) : 0;
  const m = notional > 0 ? Math.min((margin + buffer) / notional, 0.99) : 1 / lev;
  return side === "LONG" ? price * (1 - m + MMR) : price * (1 + m - MMR);
};

export function settle(a: Acct, id: number, exit: number, reason: string): Acct {
  const p = a.positions.find((x) => x.id === id);
  if (!p) return a;
  const pnl = reason === "Liquidated" ? -p.margin : Math.max(pnlOf(p, exit), -p.margin);
  const trade: Trade = {
    id: Date.now() + Math.random(),
    pair: p.pair,
    side: p.side,
    entry: p.entry,
    exit,
    pnl,
    reason,
    margin: p.margin,
    lev: p.lev,
    closedAt: Date.now(),
  };
  return {
    balance: a.balance + p.margin + pnl,
    positions: a.positions.filter((x) => x.id !== id),
    history: [trade, ...a.history].slice(0, 30),
    orders: a.orders ?? [],
  };
}
