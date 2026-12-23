"use client";

import React, { useState } from "react";

export default function TokenIcon({ symbol, size = 36 }: { symbol: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const src = `https://assets.coincap.io/assets/icons/${symbol.toLowerCase()}@2x.png`;
  return (
    <span
      className="shrink-0 overflow-hidden rounded-full border border-white/10 bg-[#211B30] grid place-items-center"
      style={{ width: size, height: size }}
      aria-label={symbol}
      title={symbol}
    >
      {!failed ? (
        <img
          src={src}
          alt={symbol}
          width={size}
          height={size}
          loading="lazy"
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="text-[10px] font-bold tracking-tight text-violet-200">{symbol.slice(0, 4)}</span>
      )}
    </span>
  );
}
