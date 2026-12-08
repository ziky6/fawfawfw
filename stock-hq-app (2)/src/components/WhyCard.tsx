"use client";
import React, { useCallback, useEffect, useState } from "react";
import type { LiveStockData } from "@/lib/anchors";

interface Why {
  headline: string; up: boolean; parts: string[]; updatedAt: number;
  headlines: { zh: string; link: string; source: string; ago: string; tone: string; credibility: string; credibilityLabel: string }[];
}

export function WhyCard({ stock, region }: { stock: LiveStockData; region: string }) {
  const [why, setWhy] = useState<Why | null>(null);
  const [err, setErr] = useState(false);
  const [, tick] = useState(0);
  const s: any = stock;
  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams({
        ticker: stock.ticker, name: stock.name || "", region,
        dayChg: String(stock.dayChg ?? 0), price: String(stock.price ?? 0),
        ma50: String(stock.ma50 ?? 0), ma200: String(s.ma200 ?? 0), _t: String(Date.now()),
      });
      const r = await fetch(`/api/why?${q}`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      setWhy(await r.json()); setErr(false);
    } catch { setErr(true); }
  }, [stock.ticker, region]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setWhy(null); load();
    const a = setInterval(load, 45000);
    const b = setInterval(() => tick((n) => n + 1), 1000);
    const vis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(a); clearInterval(b); document.removeEventListener("visibilitychange", vis); };
  }, [load]);

  const up = stock.dayChg >= 0;
  const col = up ? "var(--green)" : "var(--red)";
  const toneCol = (t: string) => (t === "利好" ? "var(--green)" : t === "利空" ? "var(--red)" : "var(--muted)");
  return (
    <div className="rounded-2xl p-5 space-y-3" style={{ background: "var(--card)", border: "1px solid var(--border)" }}>
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-semibold">📌 为什么今天{up ? "涨" : "跌"}？<span className="text-xs font-normal" style={{ color: "var(--muted)" }}> 员工 B</span></div>
        <div className="text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--muted)" }}>
          {why ? `更新于 ${Math.max(0, Math.floor((Date.now() - why.updatedAt) / 1000))} 秒前` : "分析中…"}
          <button type="button" onClick={load} className="ml-2 cursor-pointer" style={{ color: col }}>↻</button>
        </div>
      </div>
      {err && !why && <div className="text-xs" style={{ color: "var(--muted)" }}>暂时取不到新闻，稍后自动重试</div>}
      {why && (
        <>
          <div className="text-base font-semibold" style={{ color: col }}>{why.headline}</div>
          <ul className="space-y-1.5 text-sm" style={{ color: "var(--fg)" }}>
            {why.parts.map((p, i) => <li key={i}>• {p}</li>)}
          </ul>
          {why.headlines.length > 0 && (
            <div className="space-y-2 pt-1">
              {why.headlines.slice(0, 4).map((h, i) => (
                <a key={i} href={h.link} target="_blank" rel="noopener noreferrer" className="block text-xs leading-relaxed">
                  <span className="mr-1.5 px-1.5 py-0.5 rounded-full whitespace-nowrap" style={{ color: toneCol(h.tone), border: `1px solid ${toneCol(h.tone)}` }}>{h.tone}</span>
                  {h.zh}
                  <span style={{ color: "var(--muted)" }}> · {h.source} · {h.ago} · {h.credibilityLabel}</span>
                </a>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
