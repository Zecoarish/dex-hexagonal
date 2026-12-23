"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Download, X as XIcon } from "lucide-react";
import { decOf, fmt } from "../lib/trading";

export type ShareData = {
  pair: string;
  side: "LONG" | "SHORT";
  lev: number;
  pnl: number;
  roe: number | null;
  entry: number;
  mark: number;
  closed: boolean;
  margin?: number;
};

const W = 1080;
const H = 1080;
const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const BLUE = "#4F7BFF";
const VIOLET = "#8B5CF6";

const LOGO_HEX = "M50 5 L88.97 27.5 V72.5 L50 95 L11.03 72.5 V27.5 Z";
const LOGO_H = "M32 30 H44 V42 H56 V30 H68 V70 H56 V54 H44 V70 H32 Z";

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function hexPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 3;
    const px = cx + r * Math.cos(a);
    const py = cy + r * Math.sin(a);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawLogo(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 100, size / 100);
  const g = ctx.createLinearGradient(0, 0, 100, 100);
  g.addColorStop(0, BLUE);
  g.addColorStop(1, VIOLET);
  ctx.fillStyle = g;
  ctx.fill(new Path2D(LOGO_HEX));
  ctx.fillStyle = "#090817";
  ctx.fill(new Path2D(LOGO_H));
  ctx.restore();
}

function drawHexGrid(ctx: CanvasRenderingContext2D) {
  const r = 54;
  const w = Math.sqrt(3) * r;
  ctx.save();
  ctx.lineWidth = 1.4;
  for (let row = -1; row < H / (r * 1.5) + 2; row++) {
    for (let col = -1; col < W / w + 2; col++) {
      const cx = col * w + (row % 2 ? w / 2 : 0);
      const cy = row * r * 1.5;
      const alpha = 0.065 * Math.max(0, 1 - cy / H);
      if (alpha < 0.004) continue;
      ctx.strokeStyle = `rgba(148,163,255,${alpha})`;
      hexPath(ctx, cx, cy, r - 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawProfitScene(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(width / 600, height / 560);

  const glow = ctx.createRadialGradient(360, 300, 20, 360, 300, 340);
  glow.addColorStop(0, "rgba(0,255,130,0.22)");
  glow.addColorStop(1, "rgba(0,255,130,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 600, 560);

  // Bullish candles in the distance.
  const candles = [[305,205,28,55],[350,170,34,70],[398,135,38,88],[447,100,44,105],[500,65,45,125],[550,28,42,145]];
  ctx.save();
  ctx.globalAlpha = 0.55;
  candles.forEach(([cx, cy, cw, ch]) => {
    ctx.strokeStyle = "#19d77d";
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(cx + cw/2, cy - 22); ctx.lineTo(cx + cw/2, cy + ch + 18); ctx.stroke();
    ctx.fillStyle = "#16c978";
    ctx.fillRect(cx, cy, cw, ch);
  });
  ctx.restore();

  // Wheels behind the car body.
  [150, 475].forEach((cx) => {
    ctx.beginPath(); ctx.ellipse(cx, 425, 62, 82, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#05070c"; ctx.fill();
    ctx.lineWidth = 12; ctx.strokeStyle = "#263141"; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx, 425, 30, 48, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#172131"; ctx.fill();
    ctx.lineWidth = 8; ctx.strokeStyle = "#69778c"; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx, 425, 10, 18, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#8a9aac"; ctx.fill();
  });

  // Car shell.
  ctx.beginPath();
  ctx.moveTo(22, 350);
  ctx.quadraticCurveTo(35, 310, 105, 290);
  ctx.lineTo(190, 263);
  ctx.quadraticCurveTo(225, 187, 315, 176);
  ctx.quadraticCurveTo(415, 162, 475, 265);
  ctx.lineTo(548, 298);
  ctx.quadraticCurveTo(585, 314, 590, 362);
  ctx.lineTo(574, 414);
  ctx.quadraticCurveTo(565, 438, 528, 438);
  ctx.lineTo(62, 438);
  ctx.quadraticCurveTo(22, 433, 18, 397);
  ctx.closePath();
  const body = ctx.createLinearGradient(60, 270, 480, 455);
  body.addColorStop(0, "#0c854d"); body.addColorStop(0.42, "#073d2e"); body.addColorStop(1, "#021a1a");
  ctx.fillStyle = body; ctx.fill();
  ctx.lineWidth = 8; ctx.strokeStyle = "#20db88"; ctx.stroke();

  // Cabin and windshield.
  ctx.beginPath();
  ctx.moveTo(205, 280);
  ctx.lineTo(245, 205);
  ctx.quadraticCurveTo(320, 150, 392, 198);
  ctx.lineTo(452, 281);
  ctx.closePath();
  ctx.fillStyle = "rgba(5,15,24,0.92)"; ctx.fill();
  ctx.lineWidth = 10; ctx.strokeStyle = "#1a8b68"; ctx.stroke();

  // Pepe is seated fully inside the cabin.
  ctx.beginPath(); ctx.ellipse(335, 245, 67, 75, -0.08, 0, Math.PI * 2);
  const frog = ctx.createLinearGradient(280, 178, 380, 310);
  frog.addColorStop(0, "#9be94e"); frog.addColorStop(1, "#269b39");
  ctx.fillStyle = frog; ctx.fill();
  ctx.lineWidth = 5; ctx.strokeStyle = "#123d2e"; ctx.stroke();

  // Frog cheeks and mouth.
  ctx.beginPath(); ctx.ellipse(292, 263, 17, 12, 0, 0, Math.PI*2); ctx.fillStyle = "#63c84b"; ctx.fill();
  ctx.beginPath(); ctx.ellipse(378, 263, 17, 12, 0, 0, Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(296, 270); ctx.quadraticCurveTo(338, 302, 380, 264);
  ctx.strokeStyle = "#173d26"; ctx.lineWidth = 8; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(302, 274); ctx.quadraticCurveTo(338, 294, 370, 273);
  ctx.strokeStyle = "#e18b38"; ctx.lineWidth = 8; ctx.stroke();

  // Sunglasses sit on the frog's eyes.
  ctx.save();
  ctx.translate(333, 222); ctx.rotate(-0.06);
  roundRect(ctx, -58, -18, 54, 34, 10); roundRect(ctx, 5, -18, 54, 34, 10);
  ctx.fillStyle = "#080d18"; ctx.fill();
  ctx.lineWidth = 5; ctx.strokeStyle = "#91a2a8"; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-5, -6); ctx.lineTo(7, -6); ctx.strokeStyle="#111827"; ctx.lineWidth=7; ctx.stroke();
  ctx.restore();

  // Dashboard and arms stay below the windshield line.
  ctx.beginPath(); ctx.moveTo(235, 295); ctx.quadraticCurveTo(315, 315, 430, 294);
  ctx.lineTo(454, 320); ctx.quadraticCurveTo(338, 350, 220, 322); ctx.closePath();
  ctx.fillStyle = "#071c1c"; ctx.fill(); ctx.strokeStyle="#2aa878"; ctx.lineWidth=5; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(282, 297); ctx.quadraticCurveTo(305, 324, 330, 310);
  ctx.strokeStyle="#80d94b"; ctx.lineWidth=16; ctx.lineCap="round"; ctx.stroke();

  // Headlights and hood highlights.
  ctx.beginPath(); ctx.moveTo(35, 358); ctx.lineTo(90, 337); ctx.lineTo(125, 348); ctx.lineTo(91, 370); ctx.closePath();
  ctx.fillStyle="#c9fbff"; ctx.shadowColor="#60eeff"; ctx.shadowBlur=24; ctx.fill(); ctx.shadowBlur=0;
  ctx.beginPath(); ctx.moveTo(490, 348); ctx.lineTo(555, 335); ctx.lineTo(570, 350); ctx.lineTo(535, 370); ctx.closePath();
  ctx.fillStyle="#c9fbff"; ctx.shadowColor="#60eeff"; ctx.shadowBlur=24; ctx.fill(); ctx.shadowBlur=0;
  ctx.beginPath(); ctx.moveTo(115, 388); ctx.quadraticCurveTo(270, 445, 500, 390);
  ctx.strokeStyle="rgba(65,255,165,0.65)"; ctx.lineWidth=5; ctx.stroke();

  ctx.restore();
}

function drawLossScene(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(width / 500, height / 560);

  const glow = ctx.createRadialGradient(290, 330, 10, 290, 330, 330);
  glow.addColorStop(0, "rgba(248,65,92,0.16)");
  glow.addColorStop(1, "rgba(248,65,92,0)");
  ctx.fillStyle = glow; ctx.fillRect(0,0,500,560);

  // Rain and falling candles.
  ctx.save(); ctx.globalAlpha=0.36; ctx.strokeStyle="#9bb0c8"; ctx.lineWidth=2;
  for(let i=0;i<34;i++){const rx=(i*47)%500, ry=(i*71)%540;ctx.beginPath();ctx.moveTo(rx,ry);ctx.lineTo(rx-9,ry+28);ctx.stroke();}
  ctx.restore();
  const candles=[[70,78,18,65],[112,115,22,75],[157,158,18,60],[198,205,22,78]];
  candles.forEach(([cx,cy,cw,ch])=>{ctx.strokeStyle="#ef5366";ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(cx+cw/2,cy-20);ctx.lineTo(cx+cw/2,cy+ch+18);ctx.stroke();ctx.fillStyle="#dc394f";ctx.fillRect(cx,cy,cw,ch);});

  // Ground puddle.
  ctx.beginPath();ctx.ellipse(300,480,220,35,-0.03,0,Math.PI*2);ctx.fillStyle="rgba(90,125,163,0.18)";ctx.fill();
  ctx.strokeStyle="rgba(255,85,111,0.25)";ctx.lineWidth=3;ctx.stroke();

  // Small REKT sign.
  ctx.save();ctx.translate(85,390);ctx.rotate(-0.04);
  roundRect(ctx,0,0,128,85,8);ctx.fillStyle="#6b5149";ctx.fill();ctx.strokeStyle="#b18b72";ctx.lineWidth=5;ctx.stroke();
  ctx.fillStyle="#1b1317";ctx.font=`800 34px ${FONT}`;ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText("REKT",64,44);
  ctx.restore();

  // Hoodie body.
  ctx.beginPath();ctx.moveTo(190,315);ctx.quadraticCurveTo(235,275,315,300);ctx.quadraticCurveTo(415,340,422,475);
  ctx.lineTo(170,475);ctx.quadraticCurveTo(135,390,190,315);ctx.closePath();
  const hoodie=ctx.createLinearGradient(190,300,390,470);hoodie.addColorStop(0,"#463d49");hoodie.addColorStop(1,"#141725");
  ctx.fillStyle=hoodie;ctx.fill();ctx.strokeStyle="#8b7a86";ctx.lineWidth=7;ctx.stroke();
  // Hood folds and sleeves.
  ctx.beginPath();ctx.moveTo(190,360);ctx.quadraticCurveTo(235,420,280,440);ctx.strokeStyle="#887b88";ctx.lineWidth=9;ctx.stroke();
  ctx.beginPath();ctx.moveTo(390,350);ctx.quadraticCurveTo(350,415,310,430);ctx.stroke();

  // Face.
  ctx.beginPath();ctx.ellipse(292,250,94,90,-0.08,0,Math.PI*2);
  const skin=ctx.createLinearGradient(220,180,360,330);skin.addColorStop(0,"#7ed34b");skin.addColorStop(1,"#267b36");
  ctx.fillStyle=skin;ctx.fill();ctx.strokeStyle="#173b2a";ctx.lineWidth=7;ctx.stroke();

  // Beanie.
  ctx.beginPath();ctx.moveTo(198,228);ctx.quadraticCurveTo(200,122,292,120);ctx.quadraticCurveTo(385,118,390,230);
  ctx.quadraticCurveTo(300,192,198,228);ctx.closePath();ctx.fillStyle="#20283a";ctx.fill();ctx.strokeStyle="#77839a";ctx.lineWidth=7;ctx.stroke();
  ctx.beginPath();ctx.moveTo(204,216);ctx.quadraticCurveTo(300,190,384,218);ctx.strokeStyle="#59657c";ctx.lineWidth=15;ctx.stroke();

  // Tired eyes, tears, and sad mouth.
  ctx.beginPath();ctx.ellipse(253,248,25,18,0.12,0,Math.PI*2);ctx.ellipse(326,248,25,18,-0.12,0,Math.PI*2);
  ctx.fillStyle="#d8e7dc";ctx.fill();
  ctx.beginPath();ctx.ellipse(254,252,12,13,0,0,Math.PI*2);ctx.ellipse(327,252,12,13,0,0,Math.PI*2);ctx.fillStyle="#101a25";ctx.fill();
  ctx.beginPath();ctx.moveTo(231,275);ctx.quadraticCurveTo(292,247,353,275);ctx.strokeStyle="#20372c";ctx.lineWidth=7;ctx.stroke();
  ctx.beginPath();ctx.moveTo(251,267);ctx.quadraticCurveTo(241,303,258,317);ctx.quadraticCurveTo(269,301,251,267);ctx.moveTo(330,268);ctx.quadraticCurveTo(320,304,337,316);ctx.quadraticCurveTo(348,300,330,268);
  ctx.fillStyle="#79dfff";ctx.fill();ctx.strokeStyle="#b7f3ff";ctx.lineWidth=3;ctx.stroke();
  ctx.beginPath();ctx.moveTo(262,300);ctx.quadraticCurveTo(292,320,325,300);ctx.strokeStyle="#6e302b";ctx.lineWidth=9;ctx.stroke();

  // Folded arms.
  ctx.beginPath();ctx.moveTo(205,345);ctx.quadraticCurveTo(290,410,385,350);
  ctx.strokeStyle="#27743b";ctx.lineWidth=38;ctx.lineCap="round";ctx.stroke();
  ctx.beginPath();ctx.moveTo(215,350);ctx.quadraticCurveTo(295,395,369,353);
  ctx.strokeStyle="#9ad65c";ctx.lineWidth=7;ctx.stroke();

  ctx.restore();
}

function draw(canvas: HTMLCanvasElement, d: ShareData, showUsd: boolean, origin: string) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const profit = d.pnl >= 0;
  const accent = profit ? "#00e889" : "#ff536b";
  const soft = profit ? "rgba(0,232,137," : "rgba(255,83,107,";
  const dec = decOf(d.pair);
  ctx.clearRect(0,0,W,H);
  ctx.save();

  roundRect(ctx,0,0,W,H,44);ctx.clip();
  const bg=ctx.createLinearGradient(0,0,W,H);
  bg.addColorStop(0,"#070914");bg.addColorStop(0.55,"#0b1020");bg.addColorStop(1,"#100b25");
  ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);

  let glow=ctx.createRadialGradient(150,80,0,150,80,600);
  glow.addColorStop(0,"rgba(70,100,255,0.22)");glow.addColorStop(1,"rgba(70,100,255,0)");
  ctx.fillStyle=glow;ctx.fillRect(0,0,W,H);
  glow=ctx.createRadialGradient(880,500,0,880,500,520);
  glow.addColorStop(0,profit?"rgba(0,255,132,0.16)":"rgba(255,60,90,0.14)");glow.addColorStop(1,"rgba(0,0,0,0)");
  ctx.fillStyle=glow;ctx.fillRect(0,0,W,H);
  drawHexGrid(ctx);

  // Character scene is artwork in the background on the right, never an emoji over the brand mark.
  if(profit) drawProfitScene(ctx,505,210,555,560);
  else drawLossScene(ctx,625,205,430,560);

  // Fade the left half so all trading data stays legible over the artwork.
  const fade=ctx.createLinearGradient(360,0,820,0);
  fade.addColorStop(0,"rgba(7,9,20,0.98)");fade.addColorStop(0.56,"rgba(7,9,20,0.78)");fade.addColorStop(1,"rgba(7,9,20,0)");
  ctx.fillStyle=fade;ctx.fillRect(0,0,W,H);

  // Pair / leverage / side pill.
  const pillX=62,pillY=62,pillH=82;
  ctx.font=`700 38px ${FONT}`;const pairText=d.pair.toUpperCase();const pairW=ctx.measureText(pairText).width;
  const levText=`${Math.round(d.lev*10)/10}x`;ctx.font=`600 34px ${FONT}`;const levW=ctx.measureText(levText).width;
  const sideText=d.side==="LONG"?"Long":"Short";ctx.font=`700 30px ${FONT}`;const sideW=ctx.measureText(sideText).width+38;
  const pillW=34+pairW+22+levW+20+sideW+30;
  roundRect(ctx,pillX,pillY,pillW,pillH,pillH/2);ctx.fillStyle="rgba(255,255,255,0.07)";ctx.fill();ctx.strokeStyle="rgba(210,220,255,0.28)";ctx.lineWidth=2;ctx.stroke();
  ctx.textBaseline="middle";let tx=pillX+30;
  ctx.font=`700 38px ${FONT}`;ctx.fillStyle="#f8fafc";ctx.fillText(pairText,tx,pillY+pillH/2);tx+=pairW+22;
  ctx.font=`600 34px ${FONT}`;ctx.fillStyle="#aab4c8";ctx.fillText(levText,tx,pillY+pillH/2);tx+=levW+20;
  roundRect(ctx,tx,pillY+13,sideW,pillH-26,(pillH-26)/2);ctx.fillStyle=profit?"rgba(0,220,130,0.18)":"rgba(255,70,95,0.18)";ctx.fill();
  ctx.fillStyle=profit?"#4ade80":"#fb7185";ctx.font=`700 30px ${FONT}`;ctx.textAlign="center";ctx.fillText(sideText,tx+sideW/2,pillY+pillH/2);ctx.textAlign="left";

  // HEXAGONAL brand lockup.
  drawLogo(ctx,760,48,92);
  const brandGrad=ctx.createLinearGradient(870,0,1050,0);brandGrad.addColorStop(0,"#78a8ff");brandGrad.addColorStop(1,"#c4a5ff");
  ctx.fillStyle=brandGrad;ctx.font=`800 42px ${FONT}`;ctx.fillText("HEXAGONAL",870,86);
  ctx.fillStyle="#aab4c8";ctx.font=`700 18px ${FONT}`;ctx.fillText("D  E  X",872,116);

  // Main PnL display.
  const pnlAbs=Math.abs(d.pnl),useUsd=showUsd||d.roe===null;
  const bigText=useUsd?`${profit?"+":"-"}$${pnlAbs>=100?Math.round(pnlAbs).toLocaleString("en-US"):fmt(pnlAbs)}`:`${d.roe!>=0?"+":"-"}${fmt(Math.abs(d.roe!),1)}%`;
  const pnlX=66,pnlY=385,pnlW=645,pnlH=156;
  roundRect(ctx,pnlX,pnlY,pnlW,pnlH,78);
  ctx.fillStyle=profit?"rgba(3,36,27,0.92)":"rgba(43,10,19,0.93)";ctx.fill();
  ctx.strokeStyle=accent;ctx.lineWidth=4;ctx.shadowColor=accent;ctx.shadowBlur=24;ctx.stroke();ctx.shadowBlur=0;
  let fs=132;ctx.font=`800 ${fs}px ${FONT}`;
  while(ctx.measureText(bigText).width>pnlW-70&&fs>64){fs-=4;ctx.font=`800 ${fs}px ${FONT}`;}
  ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillStyle=accent;ctx.shadowColor=accent;ctx.shadowBlur=28;
  ctx.fillText(bigText,pnlX+pnlW/2,pnlY+pnlH/2+4);ctx.shadowBlur=0;ctx.textAlign="left";

  // ROE line.
  const roeText=d.roe===null?(profit?"PROFIT":"LOSS"):`ROE ${d.roe>=0?"+":"-"}${fmt(Math.abs(d.roe),1)}%`;
  ctx.font=`700 42px ${FONT}`;ctx.textAlign="center";ctx.fillStyle=profit?"#a7f3d0":"#fecdd3";
  ctx.fillText(roeText,pnlX+pnlW/2,610);ctx.textAlign="left";

  // Trade facts.
  ctx.strokeStyle="rgba(148,163,184,0.25)";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(65,675);ctx.lineTo(1015,675);ctx.stroke();
  const stats=[
    ["Entry Price",fmt(d.entry,dec),90],
    [d.closed?"Exit Price":"Mark Price",fmt(d.mark,dec),390],
    ["Margin",d.margin!==undefined?fmt(d.margin):"Perpetual",700],
  ];
  ctx.textBaseline="alphabetic";
  for(const [label,value,cx] of stats){
    ctx.font=`500 26px ${FONT}`;ctx.fillStyle="#9aa7bd";ctx.fillText(label as string,cx as number,735);
    ctx.font=`700 40px ${FONT}`;ctx.fillStyle="#f8fafc";ctx.fillText(value as string,cx as number,790);
  }

  // Footer / real origin, no fake QR code.
  const footerY=900;
  const bar=ctx.createLinearGradient(65,footerY,1015,footerY);bar.addColorStop(0,VIOLET);bar.addColorStop(1,"rgba(139,92,246,0)");
  ctx.fillStyle=bar;ctx.fillRect(65,footerY,950,3);
  ctx.font=`600 31px ${FONT}`;ctx.fillStyle="#e7e9f2";ctx.fillText("TRADE ON HEXAGONAL",72,970);
  ctx.font=`500 25px ${FONT}`;ctx.fillStyle="#9aa7bd";
  const host=origin.replace("https://","").replace("http://","");
  ctx.fillText(host,72,1010);
  ctx.textAlign="right";ctx.font=`500 19px ${FONT}`;ctx.fillStyle="rgba(148,163,184,0.75)";
  ctx.fillText("PAPER TRADING  ·  HEXAGONAL DEX TESTNET",1010,1045);ctx.textAlign="left";

  ctx.restore();

  // Outer violet frame.
  ctx.save();roundRect(ctx,2,2,W-4,H-4,42);
  const border=ctx.createLinearGradient(0,0,W,H);border.addColorStop(0,"#4f7bff");border.addColorStop(1,"#a855f7");
  ctx.strokeStyle=border;ctx.lineWidth=5;ctx.stroke();ctx.restore();
}

export default function ShareCard({ data, onClose }: { data: ShareData; onClose: () => void }) {
  const canvasRef=useRef<HTMLCanvasElement>(null);
  const [showUsd,setShowUsd]=useState(true);
  const [note,setNote]=useState("");
  const origin=typeof window!=="undefined"?window.location.origin:"";

  useEffect(()=>{if(canvasRef.current)draw(canvasRef.current,data,showUsd,origin);},[data,showUsd,origin]);
  useEffect(()=>{if(!note)return;const t=setTimeout(()=>setNote(""),2500);return()=>clearTimeout(t);},[note]);

  const toBlob=useCallback(()=>new Promise<Blob|null>((resolve)=>{
    if(!canvasRef.current)return resolve(null);
    canvasRef.current.toBlob((b)=>resolve(b),"image/png");
  }),[]);

  const fileName=`hexagonal-pnl-${data.pair}.png`;
  const save=async()=>{
    const blob=await toBlob();if(!blob)return;
    const url=URL.createObjectURL(blob);const a=document.createElement("a");
    a.href=url;a.download=fileName;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);setNote("Image saved");
  };

  const copyLink=async()=>{
    try{await navigator.clipboard.writeText(origin);setNote("Link copied");}
    catch{setNote("Could not copy link");}
  };

  const shareToX=async()=>{
    const pnlText=`${data.pnl>=0?"+":"-"}$${fmt(Math.abs(data.pnl))}`;
    const text=`${pnlText} on ${data.pair} ${Math.round(data.lev*10)/10}x ${data.side==="LONG"?"Long":"Short"} — paper trading on Hexagonal DEX`;
    try{
      const blob=await toBlob();
      if(blob){
        const file=new File([blob],fileName,{type:"image/png"});
        const nav=navigator as any;
        if(nav.canShare&&nav.canShare({files:[file]})){await nav.share({files:[file],text,url:origin});return;}
      }
    }catch(err){if(err instanceof DOMException&&err.name==="AbortError")return;}
    window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(origin)}`,"_blank","noopener,noreferrer");
    setNote("Tip: tap Save and attach the image to your post");
  };

  const btn="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-bold transition active:scale-[0.98]";
  return (
    <div className="fixed inset-0 z-[400] bg-black/85 backdrop-blur-sm overflow-y-auto" onClick={onClose}>
      <div className="min-h-full flex items-center justify-center p-4">
        <div onClick={(e)=>e.stopPropagation()} className="w-full max-w-[520px]">
          <div className="flex justify-end mb-1">
            <button onClick={onClose} aria-label="Close" className="p-2 rounded-full text-zinc-300 hover:bg-white/10"><XIcon size={20}/></button>
          </div>
          <canvas ref={canvasRef} width={W} height={H} className="block w-full h-auto rounded-2xl shadow-2xl" style={{aspectRatio:"1 / 1"}}/>
          <div className="flex items-center justify-between mt-3">
            <button onClick={save} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-sm font-semibold"><Download size={16}/>Save</button>
            {data.roe!==null&&<button onClick={()=>setShowUsd(v=>!v)} className="flex items-center gap-3 text-sm font-semibold text-zinc-300">
              SHOW AS $
              <span className={`relative w-12 h-7 rounded-full transition ${showUsd?"bg-gradient-to-r from-[#3B82F6] to-[#8B5CF6]":"bg-white/15"}`}>
                <span className={`absolute top-1 w-5 h-5 rounded-full bg-white transition-all ${showUsd?"left-6":"left-1"}`}/>
              </span>
            </button>}
          </div>
          <p className="text-sm text-zinc-400 mt-5 mb-2">Share this trade</p>
          <div className="flex gap-3">
            <button onClick={copyLink} className={`${btn} bg-white text-black`}><Copy size={16}/>COPY LINK</button>
            <button onClick={shareToX} className={`${btn} bg-gradient-to-r from-[#3B82F6] to-[#8B5CF6] text-white`}><span className="font-black text-base leading-none">𝕏</span>SHARE TO X</button>
          </div>
          <p className="h-5 mt-3 text-center text-xs text-zinc-400">{note}</p>
        </div>
      </div>
    </div>
  );
}
