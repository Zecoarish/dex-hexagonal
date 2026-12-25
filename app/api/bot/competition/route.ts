import { NextRequest, NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const dynamic = "force-dynamic";
const COOKIE = "hexagonal_session";
const START = 10000;
const FEE = 0.00045; // Hyperliquid base-tier taker fee per fill

async function hash(v:string) {
 const d=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v));
 return Array.from(new Uint8Array(d)).map(x=>x.toString(16).padStart(2,"0")).join("");
}
function json(data:unknown,status=200){return NextResponse.json(data,{status,headers:{"Cache-Control":"no-store, max-age=0"}});}
async function auth(req:NextRequest){
 const token=req.cookies.get(COOKIE)?.value;if(!token)return null;
 const {env}=getCloudflareContext();const DB=(env as any).DB;if(!DB)throw new Error("Database unavailable");
 const row=await DB.prepare("SELECT email FROM sessions WHERE token_hash=? AND expires_at>=? LIMIT 1").bind(await hash(token),Math.floor(Date.now()/1000)).first() as any;
 return row?{DB,email:row.email}:null;
}
async function schema(DB:any){
 await DB.batch([
  DB.prepare("CREATE TABLE IF NOT EXISTS bot_comp_settings(email TEXT PRIMARY KEY,enabled INTEGER NOT NULL DEFAULT 0,started_at INTEGER,ends_at INTEGER,fee_rate REAL NOT NULL DEFAULT 0.0005)"),
  DB.prepare("CREATE TABLE IF NOT EXISTS bot_comp_accounts(email TEXT NOT NULL,strategy TEXT NOT NULL,balance REAL NOT NULL DEFAULT 10000,gross_pnl REAL NOT NULL DEFAULT 0,fees REAL NOT NULL DEFAULT 0,net_pnl REAL NOT NULL DEFAULT 0,PRIMARY KEY(email,strategy))"),
  DB.prepare("CREATE TABLE IF NOT EXISTS bot_comp_positions(id TEXT PRIMARY KEY,email TEXT NOT NULL,strategy TEXT NOT NULL,symbol TEXT NOT NULL,side TEXT NOT NULL,qty REAL NOT NULL,entry REAL NOT NULL,margin REAL NOT NULL,leverage REAL NOT NULL,entry_fee REAL NOT NULL,opened_at INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'OPEN',exit REAL,exit_fee REAL,gross REAL,net REAL,closed_at INTEGER)"),
  DB.prepare("CREATE TABLE IF NOT EXISTS bot_comp_events(id INTEGER PRIMARY KEY AUTOINCREMENT,email TEXT NOT NULL,strategy TEXT NOT NULL,event TEXT NOT NULL,symbol TEXT,detail TEXT,ts INTEGER NOT NULL)"),
  DB.prepare("CREATE TABLE IF NOT EXISTS bot_comp_funding(id INTEGER PRIMARY KEY AUTOINCREMENT,email TEXT NOT NULL,strategy TEXT NOT NULL,position_id TEXT NOT NULL,symbol TEXT NOT NULL,funding_time INTEGER NOT NULL,amount REAL NOT NULL,rate REAL NOT NULL,mark_price REAL NOT NULL,UNIQUE(email,strategy,position_id,funding_time))")
 ]);
}
export async function GET(req:NextRequest){
 try{
  const u=await auth(req);if(!u)return json({error:"Unauthorized"},401);const {DB,email}=u;await schema(DB);
  await DB.prepare("INSERT OR IGNORE INTO bot_comp_settings(email,enabled,fee_rate) VALUES(?,0,?)").bind(email,FEE).run();
  const [settings,accounts,positions,history,funding]=await Promise.all([
   DB.prepare("SELECT enabled,started_at,ends_at,fee_rate FROM bot_comp_settings WHERE email=?").bind(email).first(),
   DB.prepare("SELECT strategy,balance,gross_pnl,fees,net_pnl FROM bot_comp_accounts WHERE email=?").bind(email).all(),
   DB.prepare("SELECT p.id,p.strategy,p.symbol,p.side,p.qty,p.entry,p.margin,p.leverage,p.entry_fee,p.opened_at,COALESCE((SELECT SUM(f.amount) FROM bot_comp_funding f WHERE f.position_id=p.id),0) AS funding FROM bot_comp_positions p WHERE p.email=? AND p.status='OPEN' ORDER BY p.opened_at DESC").bind(email).all(),
   DB.prepare("SELECT id,strategy,symbol,side,qty,entry,exit,leverage,margin,entry_fee,exit_fee,gross,net,opened_at,closed_at FROM bot_comp_positions WHERE email=? AND status='CLOSED' ORDER BY closed_at DESC LIMIT 100").bind(email).all(),
   DB.prepare("SELECT strategy,COALESCE(SUM(amount),0) AS funding FROM bot_comp_funding WHERE email=? GROUP BY strategy").bind(email).all()
  ]);
  let marks:Record<string,number>={};
  try {
   const mr=await fetch("https://api.hyperliquid.xyz/info",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({type:"metaAndAssetCtxs"}),signal:AbortSignal.timeout(5000)});
   if(mr.ok){const payload=await mr.json() as any;const universe=payload[0]?.universe||[],ctx=payload[1]||[];universe.forEach((x:any,i:number)=>{const p=Number(ctx[i]?.markPx||ctx[i]?.midPx);if(p>0)marks[x.name]=p;});}
  } catch {}
  const livePositions=(positions.results||[]).map((p:any)=>{const mark=marks[p.symbol]||Number(p.entry);const gross=(p.side==="LONG"?1:-1)*(mark-Number(p.entry))*Number(p.qty);const exitFee=mark*Number(p.qty)*FEE;const unrealizedNet=gross-exitFee-Number(p.entry_fee||0)+Number(p.funding||0);return {...p,mark_price:mark,unrealized_gross:gross,estimated_exit_fee:exitFee,unrealized_net:unrealizedNet};});
  return json({success:true,settings,accounts:accounts.results||[],positions:livePositions,history:history.results||[],funding:funding.results||[],strategies:["EMA_CROSS","BREAKOUT","TREND_PULLBACK"],capital:START,feeModel:{maker:0.00015,taker:FEE,assumption:"Hyperliquid base-tier taker 0.045% per fill; Hyperliquid funding history; slippage excluded"}});
 }catch(e){console.error("COMPETITION GET",e);return json({error:"Unable to load strategy competition"},500);}
}
export async function POST(req:NextRequest){
 try{
  const u=await auth(req);if(!u)return json({error:"Unauthorized"},401);const {DB,email}=u;await schema(DB);
  const body=await req.json().catch(()=>({}));const action=body.action;
  const now=Date.now();
  if(action==="close"){
   const positionId=String(body.positionId||"").trim();
   if(!positionId)return json({error:"Missing positionId"},400);
   const p=await DB.prepare("SELECT * FROM bot_comp_positions WHERE id=? AND email=? AND status='OPEN' LIMIT 1").bind(positionId,email).first() as any;
   if(!p)return json({error:"Open position not found; it may already be closed"},404);
   const market=await fetch("https://api.hyperliquid.xyz/info",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({type:"metaAndAssetCtxs"}),signal:AbortSignal.timeout(8000)});
   if(!market.ok)throw new Error("Hyperliquid market data HTTP "+market.status);
   const payload=await market.json() as any, universe=payload[0]?.universe||[],ctx=payload[1]||[];
   const index=universe.findIndex((x:any)=>String(x.name)===String(p.symbol));
   const mark=index>=0?Number(ctx[index]?.markPx||ctx[index]?.midPx):0;
   if(!(mark>0&&Number.isFinite(mark)))return json({error:"Live mark price unavailable; position was not closed"},503);
   const feeRate=Number((await DB.prepare("SELECT fee_rate FROM bot_comp_settings WHERE email=?").bind(email).first() as any)?.fee_rate)||FEE;
   const qty=Number(p.qty),entry=Number(p.entry),entryFee=Number(p.entry_fee||0);
   const gross=(p.side==="LONG"?1:-1)*(mark-entry)*qty,exitFee=mark*qty*feeRate;
   // Sync any Hyperliquid funding settlements since the last cron cycle before closing.
   const fundingResp=await fetch("https://api.hyperliquid.xyz/info",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({type:"fundingHistory",coin:p.symbol,startTime:Number(p.opened_at),endTime:now}),signal:AbortSignal.timeout(8000)});
   if(!fundingResp.ok)throw new Error("Hyperliquid funding history unavailable; position was not closed");
   const fundingRows=await fundingResp.json() as any[];
   const candleResp=await fetch("https://api.hyperliquid.xyz/info",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({type:"candleSnapshot",req:{coin:p.symbol,interval:"1h",startTime:Number(p.opened_at)-3600000,endTime:now}}),signal:AbortSignal.timeout(8000)});
   if(!candleResp.ok)throw new Error("Hyperliquid hourly candles unavailable; position was not closed");
   const candles=await candleResp.json() as any[];
   for(const ev of (Array.isArray(fundingRows)?fundingRows:[])){
    const ft=Number(ev.time),rate=Number(ev.fundingRate);
    if(!ft||ft<=Number(p.opened_at)||!Number.isFinite(rate))continue;
    const candle=(Array.isArray(candles)?candles:[]).filter((x:any)=>Number(x.T)<=ft).sort((a:any,b:any)=>Number(b.T)-Number(a.T))[0];
    const settlementMark=Number(candle?.c);
    if(!(settlementMark>0&&Number.isFinite(settlementMark)))continue;
    const amount=(p.side==="LONG"?-1:1)*Number(p.qty)*settlementMark*rate;
    const ins=await DB.prepare("INSERT OR IGNORE INTO bot_comp_funding(email,strategy,position_id,symbol,funding_time,amount,rate,mark_price) VALUES(?,?,?,?,?,?,?,?)").bind(email,p.strategy,p.id,p.symbol,ft,amount,rate,settlementMark).run();
    if(Number(ins.meta?.changes||0)>0)await DB.batch([
     DB.prepare("UPDATE bot_comp_accounts SET balance=balance+?,net_pnl=net_pnl+? WHERE email=? AND strategy=?").bind(amount,amount,email,p.strategy),
     DB.prepare("INSERT INTO bot_comp_events(email,strategy,event,symbol,detail,ts) VALUES(?,?,?,?,?,?)").bind(email,p.strategy,"FUNDING",p.symbol,"Hyperliquid rate "+(rate*100).toFixed(5)+"%; estimated settlement mark "+settlementMark+"; cashflow "+amount.toFixed(5),ft)
    ]);
   }
   const fund=await DB.prepare("SELECT COALESCE(SUM(amount),0) AS total FROM bot_comp_funding WHERE email=? AND strategy=? AND position_id=?").bind(email,p.strategy,p.id).first() as any;
   const funding=Number(fund?.total||0),net=gross-exitFee-entryFee+funding;
   const changes=await DB.prepare("UPDATE bot_comp_positions SET status='CLOSED',exit=?,exit_fee=?,gross=?,net=?,closed_at=? WHERE id=? AND email=? AND status='OPEN'").bind(mark,exitFee,gross,net,now,p.id,email).run();
   if(Number(changes.meta?.changes||0)!==1)return json({error:"Position was already closed; refresh the page"},409);
   await DB.batch([
    DB.prepare("UPDATE bot_comp_accounts SET balance=balance+?,gross_pnl=gross_pnl+?,fees=fees+?,net_pnl=net_pnl+? WHERE email=? AND strategy=?").bind(gross-exitFee,gross,exitFee,gross-exitFee,email,p.strategy),
    DB.prepare("INSERT INTO bot_comp_events(email,strategy,event,symbol,detail,ts) VALUES(?,?,?,?,?,?)").bind(email,p.strategy,"MANUAL_CLOSE",p.symbol,"Manual close at "+mark+"; gross "+gross.toFixed(4)+"; exit fee "+exitFee.toFixed(4)+"; accrued funding "+funding.toFixed(4)+"; net "+net.toFixed(4),now)
   ]);
   return json({success:true,action,positionId:p.id,mark,gross,exitFee,funding,net});
  }
  if(!["start","stop","reset"].includes(action))return json({error:"Action must be start, stop, reset, or close"},400);
  if(action==="reset"){
   await DB.batch([
    DB.prepare("UPDATE bot_comp_settings SET enabled=0,started_at=NULL,ends_at=NULL,fee_rate=? WHERE email=?").bind(FEE,email),
    DB.prepare("DELETE FROM bot_comp_positions WHERE email=?").bind(email),
    DB.prepare("DELETE FROM bot_comp_events WHERE email=?").bind(email),
    DB.prepare("DELETE FROM bot_comp_accounts WHERE email=?").bind(email)
   ]);
  }else if(action==="start"){
   await DB.prepare("INSERT INTO bot_comp_settings(email,enabled,started_at,ends_at,fee_rate) VALUES(?,1,?,?,?) ON CONFLICT(email) DO UPDATE SET enabled=1,started_at=excluded.started_at,ends_at=excluded.ends_at,fee_rate=excluded.fee_rate").bind(email,now,now+7*24*60*60*1000,FEE).run();
   for(const s of ["EMA_CROSS","BREAKOUT","TREND_PULLBACK"])await DB.prepare("INSERT OR IGNORE INTO bot_comp_accounts(email,strategy,balance) VALUES(?,?,?)").bind(email,s,START).run();
  }else{
   await DB.prepare("UPDATE bot_comp_settings SET enabled=0 WHERE email=?").bind(email).run();
  }
  return json({success:true,action,feeRate:FEE});
 }catch(e){console.error("COMPETITION POST",e);return json({error:"Unable to update strategy competition"},500);}
}
