"use client";

import React, { useState } from "react";
import { getCnName, getLogoUrls, GURU_AVATARS } from "@/lib/stockMeta";

const PALETTE = ["#2563eb", "#059669", "#d97706", "#7c3aed", "#db2777", "#0891b2", "#4f46e5"];

function hashColor(str: string): string {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export function StockLogo({ ticker, size = 28 }: { ticker: string; size?: number }) {
  const [idx, setIdx] = useState(0);
  const tkUpper = ticker.trim().toUpperCase();

  if (tkUpper === "BRK.B" || tkUpper === "BRK.A") {
    return (
      <span
        className="inline-flex items-center justify-center rounded-lg font-bold text-white shrink-0 select-none shadow-xs"
        style={{
          width: size,
          height: size,
          fontSize: Math.max(13, Math.floor(size * 0.58)),
          fontFamily: "Georgia, 'Times New Roman', serif",
          background: "linear-gradient(135deg, #1d4ed8 0%, #003399 100%)",
        }}
      >
        B
      </span>
    );
  }

  const urls = getLogoUrls(ticker);
  const url = urls[idx] ?? null;
  const short = ticker.replace(".TO", "").slice(0, 3);

  if (!url) {
    return (
      <span
        className="inline-flex items-center justify-center rounded-lg font-bold text-white shrink-0 select-none"
        style={{
          width: size,
          height: size,
          fontSize: Math.max(9, Math.floor(size * 0.34)),
          background: hashColor(ticker),
        }}
      >
        {short}
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center justify-center rounded-lg overflow-hidden shrink-0 bg-white p-0.5"
      style={{ width: size, height: size, border: "1px solid var(--border)" }}
    >
      <img
        src={url}
        alt={ticker}
        width={size - 2}
        height={size - 2}
        loading="lazy"
        onError={() => setIdx((n) => n + 1)}
        className="w-full h-full object-contain rounded-[5px]"
      />
    </span>
  );
}

export function StockTitle({
  ticker,
  fallbackName,
}: {
  ticker: string;
  fallbackName?: string;
}) {
  const cn = getCnName(ticker, fallbackName);
  return (
    <span className="truncate">
      <span className="font-semibold">{ticker}</span>
      {cn && (
        <span className="font-normal ml-0.5" style={{ color: "var(--muted)" }}>
          （{cn}）
        </span>
      )}
    </span>
  );
}

export function GuruAvatar({ id, name, size = 38 }: { id: string; name: string; size?: number }) {
  const [idx, setIdx] = useState(0);
  const meta = GURU_AVATARS[id] || { initials: name.slice(0, 2), bg: hashColor(id) };
  const urls: string[] = [];
  if (meta.ticker || meta.domain) {
    const qs = new URLSearchParams();
    if (meta.ticker) qs.set("symbol", meta.ticker);
    if (meta.domain) qs.set("domain", meta.domain);
    urls.push(`/api/logo?${qs.toString()}`);
  }
  const url = urls[idx] ?? null;

  if (!url) {
    const isSingle = meta.initials.length === 1;
    return (
      <span
        className="inline-flex items-center justify-center rounded-full font-bold text-white shrink-0 select-none"
        style={{
          width: size,
          height: size,
          fontSize: isSingle ? Math.max(13, Math.floor(size * 0.56)) : Math.max(11, Math.floor(size * 0.34)),
          fontFamily: isSingle ? "Georgia, 'Times New Roman', serif" : undefined,
          background: meta.bg,
        }}
      >
        {meta.initials}
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center justify-center rounded-full overflow-hidden shrink-0 bg-white p-1"
      style={{ width: size, height: size, border: "1px solid var(--border)" }}
    >
      <img
        src={url}
        alt={name}
        width={size - 6}
        height={size - 6}
        loading="lazy"
        onError={() => setIdx((n) => n + 1)}
        className="w-full h-full object-contain rounded-full"
      />
    </span>
  );
}
