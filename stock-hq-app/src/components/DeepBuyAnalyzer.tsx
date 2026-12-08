"use client";
import React, { useEffect, useMemo, useState } from "react";
import type { EvaluationResult, LiveStockData } from "@/lib/anchors";
import {
  buildDeepBuyReport,
  type HoldingBrief,
  type TargetConsensusData,
} from "@/lib/deepAnalysis";

interface Props {
  stock: LiveStockData;
  ev: EvaluationResult;
  holdings: HoldingBrief[];
  priceMap: Record<string, number>;
  mode?: "us" | "ashare";
}

const SCAN_STEPS = [
  "深度拆解公司基本面、护城河与财务质量（40%）…",
  "拉取华尔街/机构平均预测价格与盈利预期…",
  "推演未来多久会涨（上涨窗口与核心催化 35%）…",
  "结合当前位置与你的持仓配比生成质地评分…",
];

export function DeepBuyAnalyzer({ stock, ev, holdings, priceMap, mode = "us" }: Props) {
  const [targetData, setTargetData] = useState<TargetConsensusData | null>(null);
  const [phase, setPhase] = useState<"idle" | "scanning" | "ready">("idle");
  const [scanStep, setScanStep] = useState(0);
  const [animScore, setAnimScore] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const report = useMemo(
    () => buildDeepBuyReport(stock, ev, holdings, priceMap, mode, targetData),
    [stock, ev, holdings, priceMap, mode, targetData]
  );

  // Reset & prefetch analyst target consensus when switching ticker
  useEffect(() => {
    setPhase("idle");
    setScanStep(0);
    setAnimScore(0);
    setRevealed(false);
    setActiveKey(null);
    setTargetData(null);
    let cancelled = false;
    fetch(`/api/target?ticker=${encodeURIComponent(stock.ticker)}&_t=${Date.now()}`, {
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d) setTargetData(d);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [stock.ticker]);

  const startScan = () => {
    setPhase("scanning");
    setScanStep(0);
    setAnimScore(0);
    setRevealed(false);
    setActiveKey(null);
    // Refresh live target if not loaded yet
    if (!targetData) {
      fetch(`/api/target?ticker=${encodeURIComponent(stock.ticker)}&_t=${Date.now()}`, {
        cache: "no-store",
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d) setTargetData(d);
        })
        .catch(() => {});
    }
  };

  useEffect(() => {
    if (phase !== "scanning") return;
    const t1 = setTimeout(() => setScanStep(1), 280);
    const t2 = setTimeout(() => setScanStep(2), 580);
    const t3 = setTimeout(() => setScanStep(3), 880);
    const t4 = setTimeout(() => {
      setPhase("ready");
      requestAnimationFrame(() => setRevealed(true));
    }, 1220);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== "ready") return;
    let raf = 0;
    const start = performance.now();
    const target = report.overallScore;
    const duration = 900;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setAnimScore(Math.round(target * eased));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [phase, report.overallScore]);

  const curr = mode === "ashare" ? "¥" : "$";
  const goodCol = mode === "ashare" ? "var(--up)" : "var(--green)";
  const warnCol = mode === "ashare" ? "var(--down)" : "var(--red)";
  const toneColor = (t: "good" | "mid" | "warn") =>
    t === "good" ? goodCol : t === "mid" ? "var(--amber)" : warnCol;

  const verdictCol = toneColor(report.verdictTone);
  const upsideCol = report.upsidePct >= 0 ? goodCol : warnCol;

  const radius = 46;
  const circ = 2 * Math.PI * radius;
  const dashOffset = revealed ? circ * (1 - report.overallScore / 100) : circ;

  const cx = 90;
  const cy = 90;
  const maxR = 60;
  const axes = [
    { key: "fundamentals", label: "基本面", dx: 0, dy: -1, lx: 90, ly: 14, anchor: "middle" as const },
    { key: "riseWindow", label: "多久涨", dx: 1, dy: 0, lx: 168, ly: 94, anchor: "middle" as const },
    { key: "price", label: "目标价", dx: 0, dy: 1, lx: 90, ly: 172, anchor: "middle" as const },
    { key: "allocation", label: "配比", dx: -1, dy: 0, lx: 12, ly: 94, anchor: "middle" as const },
  ];

  const radarPoints = axes.map((a, idx) => {
    const sc = revealed ? report.dimensions[idx].score / 100 : 0.08;
    return {
      ...a,
      score: report.dimensions[idx].score,
      x: cx + a.dx * maxR * sc,
      y: cy + a.dy * maxR * sc,
    };
  });
  const polygonStr = radarPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  return (
    <div
      className="deep-analyzer-shell relative rounded-2xl p-[1px] overflow-hidden"
      style={{
        background:
          phase === "scanning"
            ? `linear-gradient(120deg, ${goodCol}, var(--amber), ${goodCol})`
            : `linear-gradient(135deg, color-mix(in srgb, ${verdictCol} 45%, var(--border)), var(--border), color-mix(in srgb, var(--amber) 30%, var(--border)))`,
      }}
    >
      <div
        className="relative rounded-[15px] p-5 sm:p-6 space-y-5 overflow-hidden"
        style={{ background: "var(--card)" }}
      >
        <div
          className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full blur-3xl transition-opacity duration-700"
          style={{ background: verdictCol, opacity: phase === "idle" ? 0.08 : 0.18 }}
        />

        {/* Header */}
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
              <span>✨ 深度分析：基本面 · 多久会涨 · 机构预测均价</span>
              <span
                className="text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap"
                style={{
                  background: `color-mix(in srgb, ${verdictCol} 14%, transparent)`,
                  color: verdictCol,
                }}
              >
                与买点锚点独立评分
              </span>
            </div>
            <div className="text-xs" style={{ color: "var(--muted)" }}>
              重点评估 {stock.ticker} 公司基本面（40%）与上涨时间窗口（35%），并取机构预测平均目标价
            </div>
          </div>

          <button
            type="button"
            onClick={startScan}
            disabled={phase === "scanning"}
            className="relative overflow-hidden px-4 py-2 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap transition-transform active:scale-95 disabled:opacity-70"
            style={{
              background: verdictCol,
              color: "#ffffff",
              boxShadow: `0 6px 20px -6px color-mix(in srgb, ${verdictCol} 65%, transparent)`,
            }}
          >
            {phase === "scanning"
              ? "正在深度扫描…"
              : phase === "ready"
              ? "↻ 重新深度分析"
              : "✨ 开始深度分析"}
          </button>
        </div>

        {/* IDLE teaser */}
        {phase === "idle" && (
          <div
            className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-all hover:opacity-95"
            onClick={startScan}
            style={{
              background: "color-mix(in srgb, var(--fg) 4%, transparent)",
              border: "1px dashed var(--border)",
            }}
          >
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-full flex items-center justify-center text-lg shrink-0 deep-float"
                style={{
                  background: `color-mix(in srgb, ${verdictCol} 16%, transparent)`,
                  color: verdictCol,
                }}
              >
                🎯
              </div>
              <div className="space-y-0.5">
                <div className="text-sm font-medium">
                  查看 {stock.name}（{stock.ticker}）公司质地评分、预计多久会涨 &amp; 机构平均预测价
                </div>
                <div className="text-xs" style={{ color: "var(--muted)" }}>
                  区别于顶部短期买点标签：重点看公司基本面、上涨周期与华尔街/机构目标均价
                </div>
              </div>
            </div>
            <span className="text-xs font-semibold whitespace-nowrap" style={{ color: verdictCol }}>
              立即分析 →
            </span>
          </div>
        )}

        {/* SCANNING state */}
        {phase === "scanning" && (
          <div className="py-4 space-y-5">
            <div className="flex flex-col sm:flex-row items-center gap-6">
              <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                <svg viewBox="0 0 100 100" className="w-24 h-24">
                  <circle cx="50" cy="50" r="44" fill="none" stroke="var(--border)" strokeWidth="1.5" />
                  <circle cx="50" cy="50" r="28" fill="none" stroke="var(--border)" strokeWidth="1" strokeDasharray="3 3" />
                  <g className="deep-radar-spin" style={{ transformOrigin: "50px 50px" }}>
                    <path
                      d="M50,50 L50,6 A44,44 0 0,1 91,34 Z"
                      fill={`color-mix(in srgb, ${verdictCol} 32%, transparent)`}
                    />
                    <line x1="50" y1="50" x2="50" y2="6" stroke={verdictCol} strokeWidth="2" strokeLinecap="round" />
                  </g>
                  <circle cx="50" cy="50" r="4" fill={verdictCol} />
                </svg>
              </div>

              <div className="flex-1 w-full space-y-2">
                {SCAN_STEPS.map((label, idx) => {
                  const done = scanStep > idx;
                  const active = scanStep === idx;
                  return (
                    <div
                      key={idx}
                      className="flex items-center gap-2.5 text-xs transition-all duration-300"
                      style={{
                        opacity: done || active ? 1 : 0.35,
                        transform: active ? "translateX(4px)" : "translateX(0)",
                      }}
                    >
                      <span
                        className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0"
                        style={{
                          background: done
                            ? goodCol
                            : active
                            ? `color-mix(in srgb, ${verdictCol} 22%, transparent)`
                            : "color-mix(in srgb, var(--fg) 8%, transparent)",
                          color: done ? "#fff" : active ? verdictCol : "var(--muted)",
                        }}
                      >
                        {done ? "✓" : idx + 1}
                      </span>
                      <span className={active ? "font-semibold" : ""}>{label}</span>
                    </div>
                  );
                })}
                <div
                  className="h-1.5 rounded-full overflow-hidden mt-3"
                  style={{ background: "color-mix(in srgb, var(--fg) 8%, transparent)" }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-300 deep-shimmer"
                    style={{
                      width: `${Math.min(100, (scanStep + 1) * 25)}%`,
                      background: `linear-gradient(90deg, ${goodCol}, var(--amber), ${verdictCol})`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* READY result state */}
        {phase === "ready" && (
          <div className="space-y-4">
            {/* Highlight Banner: Analyst Mean Target Price + Expected Time-to-Rise */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 deep-fade-up">
              <div
                className="rounded-xl p-4 space-y-1.5"
                style={{
                  background: `color-mix(in srgb, ${upsideCol} 8%, var(--card))`,
                  border: `1px solid color-mix(in srgb, ${upsideCol} 32%, var(--border))`,
                }}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold">🎯 机构平均预测价格</span>
                  <span
                    className="px-2 py-0.5 rounded-full font-semibold tabular-nums whitespace-nowrap"
                    style={{
                      background: `color-mix(in srgb, ${upsideCol} 18%, transparent)`,
                      color: upsideCol,
                    }}
                  >
                    {report.upsidePct >= 0 ? "+" : ""}
                    {report.upsidePct.toFixed(1)}% 潜在空间
                  </span>
                </div>
                <div className="flex items-baseline gap-2.5 tabular-nums">
                  <span className="text-2xl sm:text-3xl font-bold" style={{ color: upsideCol }}>
                    {curr}
                    {report.targetMean.toFixed(2)}
                  </span>
                  <span className="text-xs" style={{ color: "var(--muted)" }}>
                    现价 {curr}
                    {stock.price.toFixed(2)}
                  </span>
                </div>
                <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                  {report.isLiveTarget
                    ? `取自 ${report.analystCount || "多家"} 家机构实时预测平均数${
                        report.targetLow && report.targetHigh
                          ? `（预测区间 ${curr}${report.targetLow.toFixed(0)}–${curr}${report.targetHigh.toFixed(0)}）`
                          : ""
                      }`
                    : "参考机构/模型综合预测均价（ETF 或无机构覆盖时自动估算）"}
                </div>
              </div>

              <div
                className="rounded-xl p-4 space-y-1.5"
                style={{
                  background: "color-mix(in srgb, var(--amber) 7%, var(--card))",
                  border: "1px solid color-mix(in srgb, var(--amber) 30%, var(--border))",
                }}
              >
                <div className="text-xs font-semibold">⏱️ 预计未来多久会涨</div>
                <div className="text-lg sm:text-xl font-bold leading-snug" style={{ color: "var(--fg)" }}>
                  {report.riseWindow}
                </div>
                <div className="text-[11px] leading-relaxed" style={{ color: "var(--muted)" }}>
                  {report.riseReason}
                </div>
              </div>
            </div>

            {/* Gauge + Verdict + 4-Axis Radar */}
            <div
              className="rounded-xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-center deep-fade-up"
              style={{
                animationDelay: "60ms",
                background: "color-mix(in srgb, var(--fg) 3.5%, transparent)",
                border: "1px solid var(--border)",
              }}
            >
              <div className="md:col-span-3 flex flex-col items-center justify-center">
                <div className="relative w-28 h-28 flex items-center justify-center">
                  <svg viewBox="0 0 112 112" className="w-28 h-28 -rotate-90">
                    <circle
                      cx="56"
                      cy="56"
                      r={radius}
                      fill="none"
                      stroke="color-mix(in srgb, var(--fg) 10%, transparent)"
                      strokeWidth="8"
                    />
                    <circle
                      cx="56"
                      cy="56"
                      r={radius}
                      fill="none"
                      stroke={verdictCol}
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray={circ}
                      strokeDashoffset={dashOffset}
                      style={{
                        transition: "stroke-dashoffset 950ms cubic-bezier(0.22, 1, 0.36, 1)",
                        filter: `drop-shadow(0 0 6px color-mix(in srgb, ${verdictCol} 55%, transparent))`,
                      }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center tabular-nums">
                    <span className="text-3xl font-bold leading-none" style={{ color: verdictCol }}>
                      {animScore}
                    </span>
                    <span className="text-[10px] mt-1" style={{ color: "var(--muted)" }}>
                      {report.scoreTitle}
                    </span>
                  </div>
                </div>
              </div>

              <div className="md:col-span-5 space-y-2.5 text-center md:text-left">
                <div
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-bold whitespace-nowrap"
                  style={{
                    background: `color-mix(in srgb, ${verdictCol} 16%, transparent)`,
                    color: verdictCol,
                    border: `1px solid color-mix(in srgb, ${verdictCol} 35%, transparent)`,
                  }}
                >
                  <span>{report.verdictTone === "good" ? "🏆" : report.verdictTone === "mid" ? "⚖️" : "⚠️"}</span>
                  <span>{report.verdict}</span>
                </div>
                <p className="text-sm font-medium leading-relaxed">{report.actionLine}</p>
                <p className="text-xs leading-relaxed" style={{ color: "var(--muted)" }}>
                  {report.summary}
                </p>
              </div>

              <div className="md:col-span-4 flex flex-col items-center justify-center">
                <svg viewBox="0 0 180 184" className="w-44 h-44 overflow-visible">
                  {[0.33, 0.66, 1].map((lvl, i) => {
                    const r = maxR * lvl;
                    const pts = `${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`;
                    return (
                      <polygon
                        key={i}
                        points={pts}
                        fill="none"
                        stroke="var(--border)"
                        strokeWidth={i === 2 ? "1.2" : "0.8"}
                        strokeDasharray={i === 2 ? undefined : "2 2"}
                      />
                    );
                  })}
                  <line x1={cx} y1={cy - maxR} x2={cx} y2={cy + maxR} stroke="var(--border)" strokeWidth="0.8" />
                  <line x1={cx - maxR} y1={cy} x2={cx + maxR} y2={cy} stroke="var(--border)" strokeWidth="0.8" />

                  <polygon
                    points={polygonStr}
                    fill={`color-mix(in srgb, ${verdictCol} 22%, transparent)`}
                    stroke={verdictCol}
                    strokeWidth="2"
                    strokeLinejoin="round"
                    style={{ transition: "all 850ms cubic-bezier(0.22, 1, 0.36, 1)" }}
                  />

                  {radarPoints.map((pt) => {
                    const isAct = activeKey === pt.key;
                    return (
                      <g
                        key={pt.key}
                        className="cursor-pointer"
                        onMouseEnter={() => setActiveKey(pt.key)}
                        onMouseLeave={() => setActiveKey(null)}
                        onClick={() => setActiveKey(isAct ? null : pt.key)}
                      >
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isAct ? 6 : 4}
                          fill={verdictCol}
                          stroke="var(--card)"
                          strokeWidth="2"
                          style={{ transition: "all 600ms cubic-bezier(0.22, 1, 0.36, 1)" }}
                        />
                        <text
                          x={pt.lx}
                          y={pt.ly}
                          textAnchor={pt.anchor}
                          fontSize="11"
                          fontWeight={isAct ? "700" : "500"}
                          fill={isAct ? verdictCol : "var(--muted)"}
                        >
                          {pt.label} {pt.score}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            {/* 4 Dimension Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {report.dimensions.map((dim, idx) => {
                const c = toneColor(dim.tone);
                const isAct = activeKey === dim.key;
                return (
                  <div
                    key={dim.key}
                    onMouseEnter={() => setActiveKey(dim.key)}
                    onMouseLeave={() => setActiveKey(null)}
                    className="rounded-xl p-4 space-y-2.5 deep-fade-up transition-all duration-300"
                    style={{
                      animationDelay: `${120 + idx * 95}ms`,
                      background: isAct
                        ? `color-mix(in srgb, ${c} 8%, var(--card))`
                        : "color-mix(in srgb, var(--fg) 3%, transparent)",
                      border: `1px solid ${isAct ? c : "var(--border)"}`,
                      transform: isAct ? "translateY(-2px)" : undefined,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-sm font-semibold">
                        <span>{dim.icon}</span>
                        <span>{dim.title}</span>
                        <span className="text-[10px] font-normal" style={{ color: "var(--muted)" }}>
                          {dim.weightLabel}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className="text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
                          style={{
                            background: `color-mix(in srgb, ${c} 15%, transparent)`,
                            color: c,
                          }}
                        >
                          {dim.tag}
                        </span>
                        <span className="text-sm font-bold tabular-nums" style={{ color: c }}>
                          {dim.score}
                        </span>
                      </div>
                    </div>

                    <div
                      className="h-1.5 rounded-full overflow-hidden"
                      style={{ background: "color-mix(in srgb, var(--fg) 9%, transparent)" }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: revealed ? `${dim.score}%` : "0%",
                          background: c,
                          transition: `width 900ms cubic-bezier(0.22, 1, 0.36, 1) ${160 + idx * 95}ms`,
                        }}
                      />
                    </div>

                    <ul className="space-y-1.5 text-xs leading-relaxed" style={{ color: "var(--fg)" }}>
                      {dim.bullets.map((b, bi) => (
                        <li key={bi} className="flex items-start gap-1.5">
                          <span style={{ color: c }}>•</span>
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>

            <div className="text-[11px]" style={{ color: "var(--muted)" }}>
              注：机构平均预测价取自华尔街/卖方分析师一致目标价平均数（ETF 或无覆盖标的采用模型估算）；质地与潜力分侧重基本面与上涨周期，与顶部短期买点锚点互为补充。
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
