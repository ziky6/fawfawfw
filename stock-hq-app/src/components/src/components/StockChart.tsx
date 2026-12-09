"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";

export interface ChartPoint {
  t: number;
  timeLabel: string;
  open: number;
  high: number;
  low: number;
  close: number;
}

type RangeKey = "1D" | "1W" | "1M" | "1Y" | "10Y";
type ChartMode = "candle" | "line";

const RANGES: { key: RangeKey; label: string }[] = [
  { key: "1D", label: "1天" },
  { key: "1W", label: "1周" },
  { key: "1M", label: "1月" },
  { key: "1Y", label: "1年" },
  { key: "10Y", label: "10年" },
];

function fmtMoney(v: number) {
  return "$" + Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatLocalBarTime(ms: number, range: RangeKey): string {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (range === "1D" || range === "1W") return `${m}-${day} ${hh}:${mm}`;
  return `${y}-${m}-${day}`;
}

export default function StockChart({
  ticker,
  buyAnchorPrice,
}: {
  ticker: string;
  buyAnchorPrice?: number;
}) {
  const [range, setRange] = useState<RangeKey>("1M");
  const [mode, setMode] = useState<ChartMode>("candle");
  const [points, setPoints] = useState<ChartPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setActiveIdx(null);
    fetch(`/api/chart?symbol=${encodeURIComponent(ticker)}&range=${range}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { points: [] }))
      .then((data) => {
        if (!cancelled) {
          const raw: ChartPoint[] = Array.isArray(data.points) ? data.points : [];
          setPoints(
            raw.map((p) => ({
              ...p,
              timeLabel: p.t ? formatLocalBarTime(p.t, range) : p.timeLabel,
            }))
          );
        }
      })
      .catch(() => {
        if (!cancelled) setPoints([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ticker, range]);

  const W = 540;
  const H = 310;
  const PAD_L = 8;
  const PAD_R = 8;
  const PAD_T = 24;
  const PAD_B = 30;

  const stats = useMemo(() => {
    if (points.length === 0) return null;
    let minP = Infinity;
    let maxP = -Infinity;
    for (const p of points) {
      if (p.low < minP) minP = p.low;
      if (p.high > maxP) maxP = p.high;
    }
    const pad = Math.max((maxP - minP) * 0.08, 0.05);
    minP -= pad;
    maxP += pad;
    const first = points[0].open || points[0].close;
    const last = points[points.length - 1].close;
    const chgPct = first > 0 ? ((last - first) / first) * 100 : 0;
    return { minP, maxP, first, last, chgPct };
  }, [points]);

  const xFor = (i: number) => {
    if (points.length <= 1) return W / 2;
    return PAD_L + (i / (points.length - 1)) * (W - PAD_L - PAD_R);
  };

  const yFor = (price: number) => {
    if (!stats) return H / 2;
    const span = Math.max(stats.maxP - stats.minP, 0.01);
    return PAD_T + ((stats.maxP - price) / span) * (H - PAD_T - PAD_B);
  };

  const handlePointer = (clientX: number) => {
    if (!svgRef.current || points.length === 0) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relX = ((clientX - rect.left) / Math.max(rect.width, 1)) * W;
    const clamped = Math.max(PAD_L, Math.min(W - PAD_R, relX));
    const ratio = (clamped - PAD_L) / Math.max(W - PAD_L - PAD_R, 1);
    const idx = Math.round(ratio * (points.length - 1));
    setActiveIdx(Math.max(0, Math.min(points.length - 1, idx)));
  };

  const activePoint = activeIdx !== null ? points[activeIdx] : points[points.length - 1] || null;
  const periodUp = (stats?.chgPct ?? 0) >= 0;
  const lineColor = periodUp ? "var(--green)" : "var(--red)";

  const linePath = useMemo(() => {
    if (points.length === 0) return "";
    return points
      .map((p, i) => `${i === 0 ? "M" : "L"} ${xFor(i).toFixed(1)} ${yFor(p.close).toFixed(1)}`)
      .join(" ");
  }, [points, stats]);

  const areaPath = useMemo(() => {
    if (!linePath || points.length === 0) return "";
    const lastX = xFor(points.length - 1).toFixed(1);
    const firstX = xFor(0).toFixed(1);
    const baseY = (H - PAD_B).toFixed(1);
    return `${linePath} L ${lastX} ${baseY} L ${firstX} ${baseY} Z`;
  }, [linePath, points]);

  const candleWidth = Math.max(2.5, Math.min(8, ((W - PAD_L - PAD_R) / Math.max(points.length, 1)) * 0.62));

  return (
    <div
      className="rounded-xl p-3.5 sm:p-4 space-y-3"
      style={{ background: "color-mix(in srgb, var(--fg) 3%, transparent)" }}
    >
      {/* Top Info Bar: Hovered/Selected Price + Time + Mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
        <div className="space-y-0.5">
          {activePoint ? (
            <>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-sm font-semibold">{fmtMoney(activePoint.close)}</span>
                <span style={{ color: "var(--muted)" }}>{activePoint.timeLabel}</span>
                {stats && activeIdx === null && (
                  <span className="font-medium" style={{ color: lineColor }}>
                    {stats.chgPct >= 0 ? "+" : ""}
                    {stats.chgPct.toFixed(2)}% ({RANGES.find((r) => r.key === range)?.label})
                  </span>
                )}
              </div>
              {mode === "candle" && (
                <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                  开 {fmtMoney(activePoint.open)} · 高 {fmtMoney(activePoint.high)} · 低{" "}
                  {fmtMoney(activePoint.low)} · 收 {fmtMoney(activePoint.close)}
                </div>
              )}
            </>
          ) : (
            <span style={{ color: "var(--muted)" }}>
              {loading ? "正在加载 K 线行情..." : "暂无该周期行情数据"}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMode("candle")}
            className="px-2.5 py-1 rounded-full font-medium cursor-pointer"
            style={
              mode === "candle"
                ? { background: "var(--fg)", color: "var(--bg)" }
                : { color: "var(--muted)" }
            }
          >
            K线
          </button>
          <button
            type="button"
            onClick={() => setMode("line")}
            className="px-2.5 py-1 rounded-full font-medium cursor-pointer"
            style={
              mode === "line"
                ? { background: "var(--fg)", color: "var(--bg)" }
                : { color: "var(--muted)" }
            }
          >
            折线
          </button>
        </div>
      </div>

      {/* Interactive SVG Chart (Mouse Hover + Mobile Touch Scrubbing) */}
      <div className="relative w-full select-none touch-none">
        {loading && points.length === 0 ? (
          <div className="h-[280px] sm:h-[340px] flex items-center justify-center text-xs" style={{ color: "var(--muted)" }}>
            正在加载 {RANGES.find((r) => r.key === range)?.label} K 线...
          </div>
        ) : points.length === 0 ? (
          <div className="h-[280px] sm:h-[340px] flex items-center justify-center text-xs" style={{ color: "var(--muted)" }}>
            暂无该周期 K 线数据
          </div>
        ) : (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-[280px] sm:h-[340px] block cursor-crosshair"
            onMouseMove={(e) => handlePointer(e.clientX)}
            onMouseLeave={() => setActiveIdx(null)}
            onTouchStart={(e) => {
              if (e.touches[0]) handlePointer(e.touches[0].clientX);
            }}
            onTouchMove={(e) => {
              if (e.touches[0]) handlePointer(e.touches[0].clientX);
            }}
            onTouchEnd={() => setActiveIdx(null)}
          >
            <defs>
              <linearGradient id={`grad-${ticker}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={lineColor} stopOpacity="0.22" />
                <stop offset="100%" stopColor={lineColor} stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Optional Buy Anchor Reference Line */}
            {buyAnchorPrice &&
              stats &&
              buyAnchorPrice >= stats.minP &&
              buyAnchorPrice <= stats.maxP && (
                <g>
                  <line
                    x1={PAD_L}
                    x2={W - PAD_R}
                    y1={yFor(buyAnchorPrice)}
                    y2={yFor(buyAnchorPrice)}
                    stroke="var(--green)"
                    strokeWidth="1"
                    strokeDasharray="4 4"
                    opacity="0.55"
                  />
                  <text
                    x={W - PAD_R - 4}
                    y={yFor(buyAnchorPrice) - 4}
                    textAnchor="end"
                    fill="var(--green)"
                    fontSize="14" fontWeight="600"
                    opacity="0.85"
                  >
                    买入锚 {fmtMoney(buyAnchorPrice)}
                  </text>
                </g>
              )}

            {/* Chart Series */}
            {mode === "line" ? (
              <>
                <path d={areaPath} fill={`url(#grad-${ticker})`} />
                <path d={linePath} fill="none" stroke={lineColor} strokeWidth="2" strokeLinejoin="round" />
              </>
            ) : (
              points.map((p, i) => {
                const cx = xFor(i);
                const yHigh = yFor(p.high);
                const yLow = yFor(p.low);
                const yOpen = yFor(p.open);
                const yClose = yFor(p.close);
                const isUp = p.close >= p.open;
                const col = isUp ? "var(--green)" : "var(--red)";
                const bodyTop = Math.min(yOpen, yClose);
                const bodyH = Math.max(Math.abs(yClose - yOpen), 1.5);
                return (
                  <g key={p.t}>
                    <line x1={cx} x2={cx} y1={yHigh} y2={yLow} stroke={col} strokeWidth="1.2" />
                    <rect
                      x={cx - candleWidth / 2}
                      y={bodyTop}
                      width={candleWidth}
                      height={bodyH}
                      rx="0.8"
                      fill={col}
                    />
                  </g>
                );
              })
            )}

            {/* Min / Max Price Labels */}
            {stats && (
              <>
                <text x={PAD_L + 2} y={PAD_T + 12} fill="var(--muted)" fontSize="14" fontWeight="600">
                  高 {fmtMoney(stats.maxP)}
                </text>
                <text x={PAD_L + 2} y={H - PAD_B - 4} fill="var(--muted)" fontSize="14" fontWeight="600">
                  低 {fmtMoney(stats.minP)}
                </text>
              </>
            )}

            {/* Crosshair & Active Point Dot */}
            {activeIdx !== null && points[activeIdx] && (
              <g>
                <line
                  x1={xFor(activeIdx)}
                  x2={xFor(activeIdx)}
                  y1={PAD_T}
                  y2={H - PAD_B}
                  stroke="var(--muted)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <circle
                  cx={xFor(activeIdx)}
                  cy={yFor(points[activeIdx].close)}
                  r="4"
                  fill={mode === "line" ? lineColor : points[activeIdx].close >= points[activeIdx].open ? "var(--green)" : "var(--red)"}
                  stroke="var(--card)"
                  strokeWidth="2"
                />
              </g>
            )}

            {/* Start / End Time Axis */}
            {points.length >= 2 && (
              <>
                <text x={PAD_L + 2} y={H - 6} fill="var(--muted)" fontSize="14" fontWeight="600">
                  {points[0].timeLabel}
                </text>
                <text x={W - PAD_R - 2} y={H - 6} textAnchor="end" fill="var(--muted)" fontSize="14" fontWeight="600">
                  {points[points.length - 1].timeLabel}
                </text>
              </>
            )}
          </svg>
        )}
      </div>

      {/* Timeframe Selector: 1天 / 1周 / 1月 / 1年 / 10年 */}
      <div className="flex items-center justify-between gap-1 pt-1" style={{ borderTop: "1px solid var(--border)" }}>
        {RANGES.map((r) => {
          const active = range === r.key;
          return (
            <button
              key={r.key}
              type="button"
              onClick={() => setRange(r.key)}
              className="flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
              style={
                active
                  ? { background: "var(--fg)", color: "var(--bg)" }
                  : { color: "var(--muted)" }
              }
            >
              {r.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
