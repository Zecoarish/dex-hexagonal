type Env = { DB: any };
const INFO = "https://api.hyperliquid.xyz/info";
const START = 10000;
const FEE = 0.00045; // Hyperliquid base-tier taker fee per fill
const STRATEGIES = ["EMA_CROSS", "BREAKOUT", "TREND_PULLBACK"] as const;
type Strategy = typeof STRATEGIES[number];

async function info(body: unknown) {
  const r = await fetch(INFO, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error("Hyperliquid HTTP " + r.status);
  return r.json();
}
function ema(a: number[], n: number) { const k=2/(n+1); return a.reduce((p,v,i)=>i===0?v:v*k+p*(1-k),a[0]); }
function signalFor(s: Strategy, c: number[]): "LONG"|"SHORT"|null {
  if (c.length < 30) return null;
  const last=c[c.length-1], prev=c[c.length-2];
  if (s==="EMA_CROSS") {
    const f=ema(c.slice(-20),9), sl=ema(c.slice(-25),21), pf=ema(c.slice(-21,-1),9), ps=ema(c.slice(-26,-1),21);
    return pf<=ps&&f>sl?"LONG":pf>=ps&&f<sl?"SHORT":null;
  }
  if (s==="BREAKOUT") {
    const prior=c.slice(-21,-1), hi=Math.max(...prior), lo=Math.min(...prior);
    return last>hi?"LONG":last<lo?"SHORT":null;
  }
  const trend=ema(c.slice(-25),21), fast=ema(c.slice(-12),9);
  const up=trend>ema(c.slice(-30),26), down=trend<ema(c.slice(-30),26);
  if (up && prev<fast && last>fast) return "LONG";
  if (down && prev>fast && last<fast) return "SHORT";
  return null;
}
async function schema(DB:any) {
 await DB.batch([
  DB.prepare(`CREATE TABLE IF NOT EXISTS bot_comp_settings(email TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0, started_at INTEGER, ends_at INTEGER, fee_rate REAL NOT NULL DEFAULT 0.0005)`),
  DB.prepare(`CREATE TABLE IF NOT EXISTS bot_comp_accounts(email TEXT NOT NULL,strategy TEXT NOT NULL,balance REAL NOT NULL DEFAULT 10000,gross_pnl REAL NOT NULL DEFAULT 0,fees REAL NOT NULL DEFAULT 0,net_pnl REAL NOT NULL DEFAULT 0,PRIMARY KEY(email,strategy))`),
  DB.prepare(`CREATE TABLE IF NOT EXISTS bot_comp_positions(id TEXT PRIMARY KEY,email TEXT NOT NULL,strategy TEXT NOT NULL,symbol TEXT NOT NULL,side TEXT NOT NULL,qty REAL NOT NULL,entry REAL NOT NULL,margin REAL NOT NULL,leverage REAL NOT NULL,entry_fee REAL NOT NULL,opened_at INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'OPEN',exit REAL,exit_fee REAL,gross REAL,net REAL,closed_at INTEGER)`),
  DB.prepare(`CREATE TABLE IF NOT EXISTS bot_comp_events(id INTEGER PRIMARY KEY AUTOINCREMENT,email TEXT NOT NULL,strategy TEXT NOT NULL,event TEXT NOT NULL,symbol TEXT,detail TEXT,ts INTEGER NOT NULL)`),
  DB.prepare(`CREATE TABLE IF NOT EXISTS bot_comp_funding(id INTEGER PRIMARY KEY AUTOINCREMENT,email TEXT NOT NULL,strategy TEXT NOT NULL,position_id TEXT NOT NULL,symbol TEXT NOT NULL,funding_time INTEGER NOT NULL,amount REAL NOT NULL,rate REAL NOT NULL,mark_price REAL NOT NULL,UNIQUE(email,strategy,position_id,funding_time))`)
 ]);
}
export async function runCompetitionCycle(env:Env) {
 const DB=env.DB; if(!DB) throw new Error("D1 unavailable"); await schema(DB);
 const now=Date.now();
 const users=await DB.prepare("SELECT email,fee_rate,ends_at FROM bot_comp_settings WHERE enabled=1 AND ends_at>?").bind(now).all();
 if(!users.results?.length) return {users:0};
 const payload=await info({type:"metaAndAssetCtxs"}) as [any,any[]];
 const universe=payload[0]?.universe||[], ctx=payload[1]||[];
 const markets=universe.map((a:any,i:number)=>({symbol:String(a.name),price:Number(ctx[i]?.markPx||ctx[i]?.midPx),vol:Number(ctx[i]?.dayNtlVlm||0)})).filter((m:any)=>m.symbol&&m.price>0&&Number.isFinite(m.price)).sort((a:any,b:any)=>b.vol-a.vol).slice(0,40);
 const closes=new Map<string,number[]>();
 for(let i=0;i<markets.length;i+=5) {
  const batch=markets.slice(i,i+5);
  const vals=await Promise.all(batch.map(async(m:any)=>{try{const x=await info({type:"candleSnapshot",req:{coin:m.symbol,interval:"15m",startTime:now-40*15*60000,endTime:now}}) as any[]; return Array.isArray(x)&&x.length>30?x.slice(0,-1).map(v=>Number(v.c)):null;}catch{return null;}}));
  batch.forEach((m:any,j:number)=>{if(vals[j]?.length)closes.set(m.symbol,vals[j]!);});
 }
 // Pull Hyperliquid's hourly funding history for each open market.
 // Historical endpoint supplies applied rates/times; use the last completed hourly candle close
 // at/before settlement as an estimated settlement mark (fundingHistory has no markPx field).
 const fundingBySymbol=new Map<string,any[]>();
 const fundingUnavailable=new Set<string>();
 const openAll=await DB.prepare("SELECT DISTINCT symbol,MIN(opened_at) AS since FROM bot_comp_positions WHERE status='OPEN'").all();
 for(const row of (openAll.results||[]) as any[]) {
  try {
   const [fr,cr]=await Promise.all([
    info({type:"fundingHistory",coin:row.symbol,startTime:Math.max(0,Number(row.since||now)-60*60*1000),endTime:now}),
    info({type:"candleSnapshot",req:{coin:row.symbol,interval:"1h",startTime:Math.max(0,Number(row.since||now)-2*60*60*1000),endTime:now}})
   ]);
   if(!Array.isArray(fr)||!Array.isArray(cr))throw new Error("Unexpected Hyperliquid funding response");
   fundingBySymbol.set(row.symbol,fr.map((x:any)=>({...x,_candles:cr})));
  } catch(e) {
   fundingUnavailable.add(row.symbol);
   console.warn("Hyperliquid funding unavailable for "+row.symbol,e);
  }
 }
 let processed=0;
 for(const u of users.results as any[]) {
  const fee=Number(u.fee_rate)||FEE;
  for(const strategy of STRATEGIES) {
   await DB.prepare("INSERT OR IGNORE INTO bot_comp_accounts(email,strategy,balance) VALUES(?,?,?)").bind(u.email,strategy,START).run();
   const acct=await DB.prepare("SELECT balance FROM bot_comp_accounts WHERE email=? AND strategy=?").bind(u.email,strategy).first() as any;
   const openRows=await DB.prepare("SELECT * FROM bot_comp_positions WHERE email=? AND strategy=? AND status='OPEN'").bind(u.email,strategy).all();
   const opened=new Map((openRows.results||[]).map((p:any)=>[p.symbol,p]));
   let reservedMargin=(openRows.results||[]).reduce((sum:any,p:any)=>sum+Number(p.margin||0),0);
   for(const p of (openRows.results||[]) as any[]) {
    for(const ev of fundingBySymbol.get(p.symbol)||[]) {
     const ft=Number(ev.time), rate=Number(ev.fundingRate);\n     const candle=(ev._candles||[]).filter((x:any)=>Number(x.T)<=ft).sort((a:any,b:any)=>Number(b.T)-Number(a.T))[0];\n     const mark=Number(candle?.c);
     if(!ft||ft<=Number(p.opened_at)||!Number.isFinite(rate)||!Number.isFinite(mark)||mark<=0) continue;
     const signed=(p.side==="LONG"?-1:1)*Number(p.qty)*mark*rate;
     const ins=await DB.prepare("INSERT OR IGNORE INTO bot_comp_funding(email,strategy,position_id,symbol,funding_time,amount,rate,mark_price) VALUES(?,?,?,?,?,?,?,?)").bind(u.email,strategy,p.id,p.symbol,ft,signed,rate,mark).run();
     if(Number(ins.meta?.changes||0)>0) {
      await DB.batch([
       DB.prepare("UPDATE bot_comp_accounts SET balance=balance+?,net_pnl=net_pnl+? WHERE email=? AND strategy=?").bind(signed,signed,u.email,strategy),
       DB.prepare("INSERT INTO bot_comp_events(email,strategy,event,symbol,detail,ts) VALUES(?,?,?,?,?,?)").bind(u.email,strategy,"FUNDING",p.symbol,"Hyperliquid rate "+(rate*100).toFixed(5)+"%; estimated settlement mark "+mark+"; cashflow "+signed.toFixed(5),ft)
      ]);
     }
    }
   }
   for(const m of markets) {
    const c=closes.get(m.symbol); if(!c) continue;
    const sig=signalFor(strategy,c), p=opened.get(m.symbol) as any;
    // Never close a position while Hyperliquid funding history is unavailable: doing so would silently omit funding paid/received.
    if(p && fundingUnavailable.has(m.symbol)) continue;
    if(p) {
      const crossed=sig && sig!==p.side;
      const stopMove=p.side==="LONG"?(m.price-p.entry)/p.entry:(p.entry-m.price)/p.entry;
      if(crossed||stopMove<=-0.015) {
       const gross=p.side==="LONG"?(m.price-p.entry)*p.qty:(p.entry-m.price)*p.qty;
       const exitFee=m.price*p.qty*fee;
       const fund=await DB.prepare("SELECT COALESCE(SUM(amount),0) AS total FROM bot_comp_funding WHERE email=? AND strategy=? AND position_id=?").bind(u.email,strategy,p.id).first() as any;
       const funding=Number(fund?.total||0), net=gross-exitFee-Number(p.entry_fee||0)+funding;
       await DB.batch([
        DB.prepare("UPDATE bot_comp_positions SET status='CLOSED',exit=?,exit_fee=?,gross=?,net=?,closed_at=? WHERE id=? AND status='OPEN'").bind(m.price,exitFee,gross,net,now,p.id),
        DB.prepare("UPDATE bot_comp_accounts SET balance=balance+?,gross_pnl=gross_pnl+?,fees=fees+?,net_pnl=net_pnl+? WHERE email=? AND strategy=?").bind(gross-exitFee,gross,exitFee,gross-exitFee,u.email,strategy),
        DB.prepare("INSERT INTO bot_comp_events(email,strategy,event,symbol,detail,ts) VALUES(?,?,?,?,?,?)").bind(u.email,strategy,"CLOSE",m.symbol, "Gross "+gross.toFixed(4)+"; exit fee "+exitFee.toFixed(4)+"; funding "+funding.toFixed(4)+"; net "+net.toFixed(4),now)
       ]);
       opened.delete(m.symbol);
      }
      continue;
    }
    if(!sig) continue;
    const balance=Number(acct?.balance||START);
    const freeCapital=Math.max(0,balance-reservedMargin);
    if(freeCapital<25) continue;

    // Each strategy controls its own sizing instead of sharing a fixed 3x / 1% rule.
    // Volatility is measured from recent 15m closes; higher volatility reduces leverage.
    const returns=c.slice(-25).slice(1).map((v:number,i:number)=>Math.abs(v/c.slice(-25)[i]-1)).filter(Number.isFinite);
    const volatility=returns.length?returns.reduce((a:number,b:number)=>a+b,0)/returns.length:0.002;
    const prior=c.slice(-21,-1);
    const range=Math.max(...prior)-Math.min(...prior);
    const breakoutStrength=range>0?Math.min(Math.abs(c[c.length-1]-c[c.length-2])/range,1):0.25;
    const strategyFactor=strategy==="BREAKOUT"?1.0:strategy==="TREND_PULLBACK"?0.8:0.65;
    const conviction=Math.max(0.25,Math.min(1,0.45+breakoutStrength*0.55));
    const marginPct=Math.min(0.15,Math.max(0.02,0.02+0.13*conviction*strategyFactor));
    const margin=Math.min(freeCapital,Math.max(10,balance*marginPct));
    const leverage=Math.max(1,Math.min(50,Math.floor(0.08/Math.max(volatility,0.004))));
    const notional=margin*leverage, qty=notional/m.price, entryFee=notional*fee;
    if(balance<=entryFee||qty<=0) continue;
    const id=crypto.randomUUID();
    await DB.batch([
      DB.prepare("INSERT INTO bot_comp_positions(id,email,strategy,symbol,side,qty,entry,margin,leverage,entry_fee,opened_at,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,'OPEN')").bind(id,u.email,strategy,m.symbol,sig,qty,m.price,margin,leverage,entryFee,now),
      DB.prepare("UPDATE bot_comp_accounts SET balance=balance-?,fees=fees+?,net_pnl=net_pnl-? WHERE email=? AND strategy=?").bind(entryFee,entryFee,entryFee,u.email,strategy),
      DB.prepare("INSERT INTO bot_comp_events(email,strategy,event,symbol,detail,ts) VALUES(?,?,?,?,?,?)").bind(u.email,strategy,"OPEN",m.symbol,sig+"; 3x; margin $"+margin.toFixed(2)+"; entry fee $"+entryFee.toFixed(4),now)
    ]);
    opened.set(m.symbol,{id}); reservedMargin+=margin; processed++;
   }
  }
 }
 await DB.prepare("UPDATE bot_comp_settings SET enabled=0 WHERE enabled=1 AND ends_at<=?").bind(now).run();
 return {users:users.results.length,processed,markets:markets.length,feeRate:FEE};
}
