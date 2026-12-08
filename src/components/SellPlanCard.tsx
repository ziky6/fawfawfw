"use client";
import React, { useEffect, useMemo, useState } from "react";
import {
  computeSellTargets,
  predictTodayMove,
  type LiveStockData,
} from "@/lib/anchors";
import { getSavedCalibrationMultiplier } from "@/lib/dailyReview";

interface Props {
  stock: LiveStockData;
  avgCost?: number | null;
  mode?: "us" | "ashare";
  storagePrefix?: string;
}

export function SellPlanCard({
  stock,
  avgCost,
  mode = "us",
  storagePrefix = "",
}: Props) {
  // Re-evaluates automatically at every top-of-the-hour (HH:00) and updates countdown every minute
  const [clockNow, setClockNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = setInterval(() => {
      setClockNow(new Date());
    }, 60 * 1000);
    return () => clearInterval(id);
  }, []);

  const curr = mode === "ashare" ? "¥" : "$";
  const upCol = mode === "ashare" ? "var(--up)" : "var(--green)";
  const downCol = mode === "ashare" ? "var(--down)" : "var(--red)";

  const sell = useMemo(
    () => computeSellTargets(stock, avgCost, mode),
    [stock, avgCost, mode]
  );

  const hourKey = `${clockNow.getFullYear()}-${clockNow.getMonth()}-${clockNow.getDate()}-${clockNow.getHours()}`;
  const pred = useMemo(
    () =>
      predictTodayMove(
        stock,
        getSavedCalibrationMultiplier(storagePrefix),
        mode,
        clockNow
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stock, storagePrefix, mode, hourKey]
  );

  const fmtMoney = (v: number) => `${curr}${v.toFixed(2)}`;
  const fmtPct = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;

  return (
    <div
      className="rounded-2xl p-5 space-y-4"
      style={{ background: "var(--card)", border: "1px solid var(--border)" }}
    >
      {/* Section 1: Short-term vs Long-term Formula Sell Prices */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-semibold">
          📤 什么时候卖出？
          <span className="text-xs font-normal ml-1.5" style={{ color: "var(--muted)" }}>
            短期波段 vs 长期趋势（公式测算）
          </span>
        </div>
        {avgCost && avgCost > 0 && (
          <span
            className="text-[11px] px-2.5 py-0.5 rounded-full tabular-nums"
            style={{
              background: "color-mix(in srgb, var(--fg) 7%, transparent)",
              color: "var(--muted)",
            }}
          >
            我的均价 {fmtMoney(avgCost)}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {/* Short-Term Sell Card */}
        <div
          className="rounded-xl p-4 space-y-2.5"
          style={{
            background: "color-mix(in srgb, var(--amber) 6%, var(--card))",
            border: `1px solid ${
              sell.shortTriggered
                ? "var(--amber)"
                : "color-mix(in srgb, var(--amber) 30%, var(--border))"
            }`,
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold">⚡ 短期卖出价（1–4 周波段）</span>
            <span
              className="text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
              style={{
                background: "color-mix(in srgb, var(--amber) 16%, transparent)",
                color: "var(--amber)",
              }}
            >
              {sell.shortTriggered ? "可分批止盈" : "待达目标"}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2 tabular-nums">
            <div>
              <div className="text-2xl font-bold" style={{ color: "var(--amber)" }}>
                {fmtMoney(sell.shortSellPrice)}
              </div>
              <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                较现价 {fmtPct(sell.shortSellPct)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                短线防守止损线
              </div>
              <div className="text-sm font-semibold" style={{ color: downCol }}>
                {fmtMoney(sell.shortStopPrice)} ({fmtPct(sell.shortStopPct)})
              </div>
            </div>
          </div>

          <div className="text-xs leading-relaxed" style={{ color: "var(--fg)" }}>
            {sell.shortStatus}
          </div>
          <div className="text-[11px] leading-relaxed" style={{ color: "var(--muted)" }}>
            {sell.shortFormula}
          </div>
        </div>

        {/* Long-Term Sell Card */}
        <div
          className="rounded-xl p-4 space-y-2.5"
          style={{
            background: `color-mix(in srgb, ${upCol} 6%, var(--card))`,
            border: `1px solid color-mix(in srgb, ${upCol} 32%, var(--border))`,
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold">🏔️ 长期卖出价（1–3 年主升）</span>
            <span
              className="text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
              style={{
                background: `color-mix(in srgb, ${upCol} 16%, transparent)`,
                color: upCol,
              }}
            >
              {sell.longTriggered ? "估值偏热减仓" : "长线目标位"}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2 tabular-nums">
            <div>
              <div className="text-2xl font-bold" style={{ color: upCol }}>
                {fmtMoney(sell.longSellPrice)}
              </div>
              <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                较现价 {fmtPct(sell.longSellPct)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                长线第一减仓位
              </div>
              <div className="text-sm font-semibold" style={{ color: "var(--fg)" }}>
                {fmtMoney(sell.longTrimPrice)} ({fmtPct(sell.longTrimPct)})
              </div>
            </div>
          </div>

          <div className="text-xs leading-relaxed" style={{ color: "var(--fg)" }}>
            {sell.longStatus}
          </div>
          <div className="text-[11px] leading-relaxed" style={{ color: "var(--muted)" }}>
            {sell.longFormula}
          </div>
        </div>
      </div>

      {/* Section 2: Hourly Tomorrow Prediction + Deterministic Upcoming Events */}
      <div
        className="rounded-xl p-3.5 space-y-2"
        style={{
          background: "color-mix(in srgb, var(--fg) 3.5%, transparent)",
          border: "1px solid var(--border)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <span>⏰ 明日涨跌精细测算（每小时整点重算）</span>
            <span
              className="px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap"
              style={{
                background: `color-mix(in srgb, ${pred.up ? upCol : downCol} 16%, transparent)`,
                color: pred.up ? upCol : downCol,
              }}
            >
              {pred.tomorrowLabel}
            </span>
          </div>
          <span className="text-[11px] tabular-nums" style={{ color: "var(--muted)" }}>
            已于 {pred.hourSlot} 重算 · {pred.nextRecalcMins} 分钟后更新
          </span>
        </div>

        <div className="text-[11px] leading-relaxed" style={{ color: "var(--muted)" }}>
          {pred.formulaNote}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] font-semibold" style={{ color: "var(--fg)" }}>
            📅 未来必然事件：
          </span>
          {pred.events.length > 0 ? (
            pred.events.map((ev, i) => (
              <span
                key={i}
                title={ev.note}
                className="text-[11px] px-2 py-0.5 rounded-full whitespace-nowrap"
                style={{
                  background:
                    ev.impact === "high"
                      ? "color-mix(in srgb, var(--amber) 16%, transparent)"
                      : "color-mix(in srgb, var(--fg) 7%, transparent)",
                  color: ev.impact === "high" ? "var(--amber)" : "var(--muted)",
                }}
              >
                {ev.title}（{ev.dateStr}）
              </span>
            ))
          ) : (
            <span className="text-[11px]" style={{ color: "var(--muted)" }}>
              未来 7 天无财报/FOMC/交割日等必然大事件，纯数学量化公式主导
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
