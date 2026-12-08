"use client";
import React, { useMemo, useState } from "react";
import type { LiveStockData } from "@/lib/anchors";
import { computeDailyReview, type SentimentLabel } from "@/lib/dailyReview";

interface Props {
  stocks: LiveStockData[];
  favorites: string[];
  allQuotes?: Record<string, LiveStockData>;
  onOpenStock: (ticker: string) => void;
  onGoSearch?: () => void;
  mode?: "us" | "ashare";
  storagePrefix?: string;
}

export function DailyReviewCard({
  stocks,
  favorites,
  allQuotes,
  onOpenStock,
  onGoSearch,
  mode = "us",
  storagePrefix = "",
}: Props) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | "pos" | "neg" | "hit" | "miss">("all");

  const targetStocks = useMemo(() => {
    if (!favorites || favorites.length === 0) return [];
    const map = new Map<string, LiveStockData>();
    for (const s of stocks) map.set(s.ticker.toUpperCase(), s);
    if (allQuotes) {
      for (const [k, v] of Object.entries(allQuotes)) {
        if (v) map.set(k.toUpperCase(), v);
      }
    }
    return favorites
      .map((tk) => map.get(tk.toUpperCase()))
      .filter((x): x is LiveStockData => Boolean(x));
  }, [stocks, favorites, allQuotes]);

  const report = useMemo(
    () => (targetStocks.length > 0 ? computeDailyReview(targetStocks, storagePrefix, mode) : null),
    [targetStocks, storagePrefix, mode]
  );

  // Empty favorites state (e.g. Public Edition before user adds any favorites)
  if (!favorites || favorites.length === 0) {
    return (
      <div
        className="rounded-2xl p-4 sm:p-5 space-y-2.5"
        style={{ background: "var(--card)", border: "1px dashed var(--border)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">🏆 昨日战绩 · 今日看法变化（等待收藏加入）</span>
            <span
              className="text-[11px] px-2 py-0.5 rounded-full whitespace-nowrap"
              style={{
                background: "color-mix(in srgb, var(--amber) 14%, transparent)",
                color: "var(--amber)",
              }}
            >
              仅追踪你的收藏
            </span>
          </div>
          {onGoSearch && (
            <button
              type="button"
              onClick={onGoSearch}
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap"
              style={{ background: "var(--fg)", color: "var(--bg)" }}
            >
              去收藏股票 →
            </button>
          )}
        </div>
        <div
          className="rounded-xl p-3.5 space-y-2 text-xs leading-relaxed"
          style={{
            background: "color-mix(in srgb, var(--fg) 3%, transparent)",
            border: "1px solid var(--border)",
          }}
        >
          <div className="font-semibold" style={{ color: "var(--fg)" }}>
            📋 战绩与预测规则说明
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" style={{ color: "var(--muted)" }}>
            <div>
              <b style={{ color: "var(--fg)" }}>① 只看你的收藏：</b>
              点 💰 收藏后系统自动记住全部自选股，仅追踪你关注的标的。
            </div>
            <div>
              <b style={{ color: "var(--fg)" }}>② 09:30 开盘周期：</b>
              盘中有真实趋势切换才会逐只加入并锁定预测，锁定后绝不篡改。
            </div>
            <div>
              <b style={{ color: "var(--fg)" }}>③ 转积极判对错：</b>
              看跌→震荡/看涨后，跌了算错；涨在预测 ±0.5% 内或涨更多算对。
            </div>
            <div>
              <b style={{ color: "var(--fg)" }}>④ 转消极判对错：</b>
              看涨→震荡/看跌后，涨了算错；跌在预测 ±0.5% 内或跌更多算对。
            </div>
          </div>
          <div className="text-[11px] pt-0.5" style={{ color: "var(--muted)" }}>
            🔒 保留 100% 真实记录：次日 09:30 自动结算昨日对错并温和校准，不为冲数字造假，以长期稳定为先。
          </div>
        </div>
      </div>
    );
  }

  if (!report) return null;

  const upCol = mode === "ashare" ? "var(--up)" : "var(--green)";
  const downCol = mode === "ashare" ? "var(--down)" : "var(--red)";
  const accCol =
    !report.hasRealYesterday || report.totalChanged === 0
      ? "var(--muted)"
      : report.accuracyPct >= 75
      ? upCol
      : report.accuracyPct >= 55
      ? "var(--amber)"
      : downCol;

  const sentCol = (s: SentimentLabel) =>
    s === "看涨" ? upCol : s === "看跌" ? downCol : "var(--amber)";

  const fmtPct = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
  const fmtPred = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;

  const filteredItems = report.settledItems.filter((it) => {
    if (filter === "pos") return it.shiftDir === "positive";
    if (filter === "neg") return it.shiftDir === "negative";
    if (filter === "hit") return it.hit;
    if (filter === "miss") return !it.hit;
    return true;
  });

  return (
    <>
      {/* 50/50 Split Home #1 Row: Left = Yesterday's Real Record, Right = Today's Live Incremental Changes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* LEFT HALF: Yesterday's 100% Real Locked Record */}
        <div
          onClick={() => {
            if (report.hasRealYesterday && report.totalChanged > 0) setOpen(true);
          }}
          className={`rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3 ${
            report.hasRealYesterday && report.totalChanged > 0 ? "cursor-pointer hover:opacity-95" : ""
          }`}
          style={{
            background: "var(--card)",
            border: `1px solid ${
              report.hasRealYesterday && report.totalChanged > 0
                ? `color-mix(in srgb, ${accCol} 34%, var(--border))`
                : "var(--border)"
            }`,
          }}
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold">🏆 昨日收藏战绩</span>
                <span
                  className="text-[11px] px-2 py-0.5 rounded-full whitespace-nowrap"
                  style={{
                    background: "color-mix(in srgb, var(--fg) 7%, transparent)",
                    color: "var(--muted)",
                  }}
                >
                  🔒 真实锁定 · 不可篡改
                </span>
              </div>
              {report.hasRealYesterday && report.totalChanged > 0 && (
                <div className="flex items-center gap-2 tabular-nums">
                  <span className="text-xs font-semibold" style={{ color: upCol }}>
                    对 {report.hits}
                  </span>
                  <span className="text-xs font-semibold" style={{ color: downCol }}>
                    错 {report.misses}
                  </span>
                  <span className="text-xl font-bold" style={{ color: accCol }}>
                    {report.accuracyPct}%
                  </span>
                </div>
              )}
            </div>

            {!report.hasRealYesterday ? (
              <div
                className="rounded-xl p-3.5 space-y-1.5"
                style={{
                  background: "color-mix(in srgb, var(--fg) 3.5%, transparent)",
                  border: "1px dashed var(--border)",
                }}
              >
                <div className="text-xs font-semibold">⏳ 首个真实周期记录中（{report.cycleId}）</div>
                <p className="text-xs leading-relaxed" style={{ color: "var(--muted)" }}>
                  已为你的 {report.todayTrackedCount} 只收藏锁定今日开盘基线。为保证 100% 真实、绝不伪造历史战绩，明天 09:30 开盘后将自动结算首份真实对错记录。
                </p>
              </div>
            ) : report.totalChanged === 0 ? (
              <div
                className="rounded-xl p-3.5 text-xs leading-relaxed"
                style={{
                  background: "color-mix(in srgb, var(--fg) 3.5%, transparent)",
                  color: "var(--muted)",
                }}
              >
                昨日（{report.prevCycleId}）你的收藏股均未发生趋势切换，保持稳健观察（0 条变化，无虚构记录）。
              </div>
            ) : (
              <>
                <div
                  className="h-1.5 rounded-full overflow-hidden"
                  style={{ background: "color-mix(in srgb, var(--fg) 10%, transparent)" }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-700"
                    style={{ width: `${report.accuracyPct}%`, background: accCol }}
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {report.settledItems.slice(0, 4).map((it) => {
                    const c = it.shiftDir === "positive" ? upCol : downCol;
                    return (
                      <span
                        key={it.ticker}
                        className="px-2.5 py-1 rounded-full tabular-nums whitespace-nowrap"
                        style={{
                          background: `color-mix(in srgb, ${c} 12%, transparent)`,
                          color: c,
                        }}
                      >
                        {it.ticker} {it.transitionLabel} · 预{fmtPred(it.predictedPct)} 实{fmtPct(it.actualChgPct)}{" "}
                        {it.hit ? "✓" : "✕"}
                      </span>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 text-xs">
            <span style={{ color: "var(--muted)" }}>
              稳健优先 · 多头 {report.params.bullMagScale.toFixed(2)}x / 空头 {report.params.bearMagScale.toFixed(2)}x
            </span>
            {report.hasRealYesterday && report.totalChanged > 0 && (
              <span className="font-semibold whitespace-nowrap" style={{ color: accCol }}>
                查看完整明细 →
              </span>
            )}
          </div>
        </div>

        {/* RIGHT HALF: Today's Live Incremental Changes (added slowly as genuine shifts occur) */}
        <div
          className="rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3"
          style={{ background: "var(--card)", border: "1px solid var(--border)" }}
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold">📡 今日看法变化</span>
                <span
                  className="text-[11px] px-2 py-0.5 rounded-full whitespace-nowrap"
                  style={{
                    background: `color-mix(in srgb, ${upCol} 12%, transparent)`,
                    color: upCol,
                  }}
                >
                  有变化才逐步加入
                </span>
              </div>
              <span className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                已触发 {report.todayChanges.length} / 观察 {report.todayTrackedCount} 只
              </span>
            </div>

            {report.todayChanges.length === 0 ? (
              <div
                className="rounded-xl p-3.5 space-y-1.5"
                style={{
                  background: "color-mix(in srgb, var(--fg) 3.5%, transparent)",
                  border: "1px dashed var(--border)",
                }}
              >
                <div className="text-xs font-medium">盘中持续观察中，今日暂无新变化</div>
                <p className="text-xs leading-relaxed" style={{ color: "var(--muted)" }}>
                  不一口气硬凑数量：只有当你收藏的股票真正跨越「看涨 / 震荡 / 看跌」边界时，才会逐只加入此处并锁定当时预测，次日 09:30 自动结算到左侧昨日战绩。
                </p>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                {report.todayChanges.map((ch) => {
                  const c = ch.shiftDir === "positive" ? upCol : downCol;
                  return (
                    <button
                      key={ch.ticker}
                      type="button"
                      onClick={() => onOpenStock(ch.ticker)}
                      className="w-full text-left rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer hover:opacity-90"
                      style={{
                        background: "color-mix(in srgb, var(--fg) 3.5%, transparent)",
                        border: "1px solid var(--border)",
                      }}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-semibold">{ch.ticker}</span>
                        <span style={{ color: sentCol(ch.fromSentiment) }}>{ch.fromSentiment}</span>
                        <span style={{ color: "var(--muted)" }}>→</span>
                        <span className="font-semibold" style={{ color: sentCol(ch.toSentiment) }}>
                          {ch.toSentiment}
                        </span>
                        <span className="text-[10px] tabular-nums" style={{ color: "var(--muted)" }}>
                          {ch.lockedAt} 锁定
                        </span>
                      </div>
                      <span className="font-semibold tabular-nums whitespace-nowrap shrink-0" style={{ color: c }}>
                        预测 {fmtPred(ch.predictedPct)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 text-xs">
            <span style={{ color: "var(--muted)" }}>{report.cycleWindowLabel}</span>
            <span style={{ color: "var(--muted)" }}>一旦锁定不可修改</span>
          </div>
        </div>
      </div>

      {/* Full Detail Modal for Yesterday's Real Settled Record */}
      {open && report.hasRealYesterday && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,0.74)", backdropFilter: "blur(6px)" }}
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl p-5 sm:p-6 space-y-5"
            style={{ background: "var(--card)", border: "1px solid var(--border)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-lg font-semibold flex items-center gap-2 flex-wrap">
                  <span>🏆 昨日真实战绩明细（{report.prevCycleId}）</span>
                  <span
                    className="text-xs font-normal px-2 py-0.5 rounded-full"
                    style={{
                      background: "color-mix(in srgb, var(--fg) 7%, transparent)",
                      color: "var(--muted)",
                    }}
                  >
                    🔒 原始锁定数据
                  </span>
                </div>
                <div className="text-xs mt-1 leading-relaxed" style={{ color: "var(--muted)" }}>
                  判定规则：<b style={{ color: upCol }}>转积极</b>（跌算错，涨 ≥ 预测 -0.5% 或涨更多算对）·{" "}
                  <b style={{ color: downCol }}>转消极</b>（涨算错，跌 ≤ 预测 +0.5% 或跌更多算对）
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-2.5 py-1 rounded-full text-xs cursor-pointer shrink-0"
                style={{
                  background: "color-mix(in srgb, var(--fg) 8%, transparent)",
                  color: "var(--muted)",
                }}
              >
                ✕ 关闭
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-stretch">
              <div
                className="sm:col-span-4 rounded-xl p-4 flex flex-col items-center justify-center text-center"
                style={{
                  background: `color-mix(in srgb, ${accCol} 10%, transparent)`,
                  border: `1px solid color-mix(in srgb, ${accCol} 32%, var(--border))`,
                }}
              >
                <div className="text-xs" style={{ color: "var(--muted)" }}>
                  昨日真实胜率
                </div>
                <div className="text-4xl font-bold tabular-nums mt-1" style={{ color: accCol }}>
                  {report.accuracyPct}%
                </div>
                <div className="text-xs mt-1 tabular-nums flex items-center gap-2">
                  <span className="font-semibold" style={{ color: upCol }}>对 {report.hits}</span>
                  <span style={{ color: "var(--muted)" }}>·</span>
                  <span className="font-semibold" style={{ color: downCol }}>错 {report.misses}</span>
                </div>
              </div>

              <div
                className="sm:col-span-8 rounded-xl p-4 space-y-2 flex flex-col justify-center"
                style={{
                  background: "color-mix(in srgb, var(--fg) 3.5%, transparent)",
                  border: "1px solid var(--border)",
                }}
              >
                <div className="text-xs font-semibold flex items-center justify-between gap-2 flex-wrap">
                  <span>🛡️ 稳健校准日志（已沉淀 {report.params.learnedDays} 个周期）</span>
                  <span className="text-[11px] tabular-nums" style={{ color: "var(--muted)" }}>
                    多头 {report.params.bullMagScale.toFixed(2)}x · 空头 {report.params.bearMagScale.toFixed(2)}x
                  </span>
                </div>
                <ul className="space-y-1 text-xs leading-relaxed" style={{ color: "var(--fg)" }}>
                  {report.params.diagnosisLogs.map((n, i) => (
                    <li key={i}>• {n}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ["all", `全部 (${report.totalChanged})`],
                  ["pos", `📈 转积极 (${report.posTotal})`],
                  ["neg", `📉 转消极 (${report.negTotal})`],
                  ["hit", `✅ 对 (${report.hits})`],
                  ["miss", `❌ 错 (${report.misses})`],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilter(k)}
                  className="px-3 py-1 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap"
                  style={
                    filter === k
                      ? { background: "var(--fg)", color: "var(--bg)" }
                      : {
                          background: "color-mix(in srgb, var(--fg) 6%, transparent)",
                          color: "var(--muted)",
                        }
                  }
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div
              className="rounded-xl divide-y overflow-hidden"
              style={{ border: "1px solid var(--border)" }}
            >
              {filteredItems.map((it) => {
                const dirCol = it.shiftDir === "positive" ? upCol : downCol;
                return (
                  <button
                    key={it.ticker}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onOpenStock(it.ticker);
                    }}
                    className="w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer hover:opacity-90"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold">{it.ticker}</span>
                        <span className="truncate" style={{ color: "var(--muted)" }}>
                          {it.name}
                        </span>
                        <span
                          className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap"
                          style={{
                            background: `color-mix(in srgb, ${dirCol} 14%, transparent)`,
                            color: dirCol,
                          }}
                        >
                          {it.shiftTag} · {it.lockedAt} 锁定
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] tabular-nums">
                        <span style={{ color: sentCol(it.fromSentiment) }}>{it.fromSentiment}</span>
                        <span style={{ color: "var(--muted)" }}>→</span>
                        <span className="font-semibold" style={{ color: sentCol(it.toSentiment) }}>
                          {it.toSentiment}
                        </span>
                        <span style={{ color: "var(--muted)" }}>
                          · 锁定预测{" "}
                          <b style={{ color: it.predictedPct >= 0 ? upCol : downCol }}>
                            {fmtPred(it.predictedPct)}
                          </b>
                        </span>
                        <span style={{ color: "var(--muted)" }}>· {it.hitNote}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                      <span
                        className="text-xs font-semibold"
                        style={{ color: it.actualChgPct >= 0 ? upCol : downCol }}
                      >
                        实际 {fmtPct(it.actualChgPct)}
                      </span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap"
                        style={
                          it.hit
                            ? {
                                background: `color-mix(in srgb, ${upCol} 15%, transparent)`,
                                color: upCol,
                              }
                            : {
                                background: `color-mix(in srgb, ${downCol} 15%, transparent)`,
                                color: downCol,
                              }
                        }
                      >
                        {it.hit ? "✓ 对" : "✕ 错"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
