"use client";

import React, { useMemo, useState } from "react";
import { evaluateAnchors, LiveStockData } from "@/lib/anchors";
import { DEFAULT_FX_RATES, getRegion, RegionCode, REGIONS, UserProfile } from "@/lib/regions";
import { StockLogo, StockTitle } from "@/components/StockLogo";

interface RecommendedPick {
  ticker: string;
  bucket: "etf" | "defensive" | "tech";
  bucketLabel: string;
  allocUsd: number;
  price: number;
  estShares: number;
  reason: string;
  verdictText?: string;
}

const BUCKET_PRESETS = [
  { label: "稳健新手", desc: "基金为主，波动小", etf: 50, def: 30, tech: 20 },
  { label: "均衡成长", desc: "攻守兼备，经典配比", etf: 35, def: 25, tech: 40 },
  { label: "进取科技", desc: "看好 AI 与高成长", etf: 20, def: 20, tech: 60 },
];

export function OnboardingWizard({
  open,
  initialProfile,
  fxRates,
  marketStocks,
  onSkip,
  onComplete,
}: {
  open: boolean;
  initialProfile: UserProfile;
  fxRates: Record<string, number>;
  marketStocks: LiveStockData[];
  onSkip: (region: RegionCode) => void;
  onComplete: (result: {
    profile: UserProfile;
    addFavorites: string[];
    addHoldings: { ticker: string; shares: number; avgCost: number }[];
  }) => void;
}) {
  const [step, setStep] = useState<number>(1); // 1..5 = questions, 6 = recommendations
  const [region, setRegion] = useState<RegionCode>(initialProfile.region);
  const [experience, setExperience] = useState<UserProfile["experience"]>(initialProfile.experience);
  const [budgetLocal, setBudgetLocal] = useState<string>(() => {
    const reg = getRegion(initialProfile.region);
    const rate = fxRates[reg.currency] || reg.defaultRate;
    return String(Math.round((initialProfile.budgetUsd || 5000) * rate));
  });
  const [etfPct, setEtfPct] = useState<number>(initialProfile.etfPct);
  const [defPct, setDefPct] = useState<number>(initialProfile.defPct);
  const [techPct, setTechPct] = useState<number>(initialProfile.techPct);
  const [risk, setRisk] = useState<UserProfile["risk"]>(initialProfile.risk);

  const [favChecked, setFavChecked] = useState<Record<string, boolean>>({});
  const [holdChecked, setHoldChecked] = useState<Record<string, boolean>>({});

  const regCfg = getRegion(region);
  const rate = fxRates[regCfg.currency] || DEFAULT_FX_RATES[regCfg.currency] || regCfg.defaultRate;
  const budgetUsd = Math.max(100, (parseFloat(budgetLocal) || 3000) / Math.max(rate, 0.01));

  // Build tailored recommendations based on all 5 answers + live prices
  const picks = useMemo<RecommendedPick[]>(() => {
    const byTk = new Map(marketStocks.map((s) => [s.ticker, s]));
    const fallbackPrices: Record<string, number> = {
      VOO: 545, SPMO: 126, QQQ: 520,
      KO: 64, PG: 168, JNJ: 155, COST: 910, WMT: 92, JPM: 245, UNH: 520,
      AAPL: 230, MSFT: 425, GOOG: 285, NVDA: 135, AMD: 145, AMZN: 215,
    };

    // Tailor pool by experience + risk
    const etfPool =
      risk === "conservative" || experience === "beginner"
        ? ["VOO", "SPMO"]
        : risk === "aggressive"
        ? ["QQQ", "SPMO"]
        : ["VOO", "SPMO"];

    const defPool =
      risk === "conservative" || experience === "beginner"
        ? ["KO", "PG", "JNJ"]
        : risk === "aggressive"
        ? ["JPM", "COST", "WMT"]
        : ["KO", "COST", "JNJ"];

    const techPool =
      risk === "conservative" || experience === "beginner"
        ? ["AAPL", "MSFT"]
        : risk === "aggressive"
        ? ["NVDA", "GOOG", "AMD"]
        : ["GOOG", "NVDA", "MSFT"];

    const sortBest = (list: string[]) =>
      [...list].sort((a, b) => {
        const sa = byTk.get(a);
        const sb = byTk.get(b);
        const rank = (s?: LiveStockData) => {
          if (!s) return 3;
          const v = evaluateAnchors(s).verdict;
          return v === "strong_buy" ? 0 : v === "buy" ? 1 : 2;
        };
        return rank(sa) - rank(sb);
      });

    const out: RecommendedPick[] = [];
    const addBucket = (
      pool: string[],
      pct: number,
      bucket: "etf" | "defensive" | "tech",
      bucketLabel: string,
      maxCount: number,
      reasonFor: (tk: string) => string
    ) => {
      if (pct <= 0) return;
      const chosen = sortBest(pool).slice(0, maxCount);
      const perUsd = (budgetUsd * (pct / 100)) / Math.max(chosen.length, 1);
      for (const tk of chosen) {
        const st = byTk.get(tk);
        const price = st?.price || fallbackPrices[tk] || 150;
        const ev = st ? evaluateAnchors(st) : null;
        out.push({
          ticker: tk,
          bucket,
          bucketLabel,
          allocUsd: Math.round(perUsd),
          price,
          estShares: Math.max(0.1, Math.round((perUsd / price) * 10) / 10),
          reason: reasonFor(tk),
          verdictText: ev?.verdictText,
        });
      }
    };

    addBucket(etfPool, etfPct, "etf", "指数基金", etfPct >= 35 ? 2 : 1, (tk) =>
      tk === "VOO" ? "标普500核心底仓，长期稳健省心" : tk === "QQQ" ? "纳斯达克100科技龙头一篮子" : "标普动量精选，兼顾成长与分散"
    );
    addBucket(defPool, defPct, "defensive", "防御消费", defPct >= 25 ? 2 : 1, (tk) =>
      tk === "KO" ? "全球消费现金牛，熊市抗跌高分红" : tk === "COST" ? "会员制零售龙头，盈利极其稳定" : tk === "JPM" ? "美国第一大行，高利率受益" : "日常刚需消费/医疗防御底仓"
    );
    addBucket(techPool, techPct, "tech", "科技成长", techPct >= 40 ? 3 : 2, (tk) =>
      tk === "NVDA" ? "AI 算力核心霸主，高弹性龙头" : tk === "GOOG" ? "搜索+云+AI 估值合理，护城河深" : tk === "AMD" ? "AI 芯片第二极，回调具性价比" : "现金流充沛的顶级科技巨头"
    );

    return out;
  }, [marketStocks, experience, risk, etfPct, defPct, techPct, budgetUsd]);

  if (!open) return null;

  const adjustSliders = (which: "etf" | "def" | "tech", val: number) => {
    const v = Math.max(0, Math.min(100, val));
    if (which === "etf") {
      const rem = 100 - v;
      const sumOther = defPct + techPct;
      const newDef = sumOther > 0 ? Math.round((defPct / sumOther) * rem) : Math.round(rem / 2);
      setEtfPct(v);
      setDefPct(newDef);
      setTechPct(100 - v - newDef);
    } else if (which === "def") {
      const rem = 100 - v;
      const sumOther = etfPct + techPct;
      const newEtf = sumOther > 0 ? Math.round((etfPct / sumOther) * rem) : Math.round(rem / 2);
      setDefPct(v);
      setEtfPct(newEtf);
      setTechPct(100 - v - newEtf);
    } else {
      const rem = 100 - v;
      const sumOther = etfPct + defPct;
      const newEtf = sumOther > 0 ? Math.round((etfPct / sumOther) * rem) : Math.round(rem / 2);
      setTechPct(v);
      setEtfPct(newEtf);
      setDefPct(100 - v - newEtf);
    }
  };

  const budgetPresets = [
    { label: `约 ${regCfg.symbol}${Math.round(1000 * rate).toLocaleString()}`, usd: 1000 },
    { label: `约 ${regCfg.symbol}${Math.round(5000 * rate).toLocaleString()}`, usd: 5000 },
    { label: `约 ${regCfg.symbol}${Math.round(15000 * rate).toLocaleString()}`, usd: 15000 },
    { label: `约 ${regCfg.symbol}${Math.round(50000 * rate).toLocaleString()}`, usd: 50000 },
  ];

  const handleFinish = () => {
    const profile: UserProfile = {
      region,
      experience,
      budgetUsd: Math.round(budgetUsd),
      etfPct,
      defPct,
      techPct,
      risk,
      completed: true,
    };
    const addFavorites = picks.filter((p) => favChecked[p.ticker]).map((p) => p.ticker);
    const addHoldings = picks
      .filter((p) => holdChecked[p.ticker])
      .map((p) => ({ ticker: p.ticker, shares: p.estShares, avgCost: p.price }));
    onComplete({ profile, addFavorites, addHoldings });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto"
      style={{ background: "rgba(0,0,0,0.72)", backdropFilter: "blur(6px)" }}
    >
      <div
        className="w-full max-w-lg rounded-3xl p-5 sm:p-6 space-y-5 my-auto"
        style={{ background: "var(--card)", border: "1px solid var(--border)" }}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-medium" style={{ color: "var(--green)" }}>
              {step <= 5 ? `定制你的投资主页 · 第 ${step} / 5 题` : "🎯 你的专属定制推荐"}
            </div>
            <div className="text-base sm:text-lg font-semibold mt-0.5">
              {step === 1 && "你目前所在的国家 / 常用币种？"}
              {step === 2 && "你之前有投资过美股或基金吗？"}
              {step === 3 && "大概准备拿多少钱来投资？"}
              {step === 4 && "希望三类资产各占多少比例？"}
              {step === 5 && "如果股票一周跌了 10%，你的心态是？"}
              {step === 6 && "为你量身定制的买股清单（可自由勾选）"}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSkip(region)}
            className="text-xs px-3 py-1.5 rounded-full cursor-pointer shrink-0"
            style={{ border: "1px solid var(--border)", color: "var(--muted)" }}
          >
            跳过
          </button>
        </div>

        {/* Progress Bar */}
        <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "color-mix(in srgb, var(--fg) 10%, transparent)" }}>
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{ width: `${(step / 6) * 100}%`, background: "var(--green)" }}
          />
        </div>

        {/* Q1: Country / Currency */}
        {step === 1 && (
          <div className="grid grid-cols-2 gap-2.5">
            {REGIONS.map((r) => {
              const active = region === r.code;
              return (
                <button
                  key={r.code}
                  type="button"
                  onClick={() => {
                    setRegion(r.code);
                    const nextRate = fxRates[r.currency] || r.defaultRate;
                    setBudgetLocal(String(Math.round(5000 * nextRate)));
                  }}
                  className="text-left rounded-2xl p-3.5 cursor-pointer transition-all"
                  style={{
                    border: active ? "1.5px solid var(--green)" : "1px solid var(--border)",
                    background: active ? "color-mix(in srgb, var(--green) 12%, transparent)" : "transparent",
                  }}
                >
                  <div className="text-lg">{r.flag}</div>
                  <div className="text-sm font-semibold mt-1">{r.name}</div>
                  <div className="text-xs" style={{ color: "var(--muted)" }}>
                    自动折算 {r.currencyName}（{r.symbol}）
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Q2: Experience */}
        {step === 2 && (
          <div className="space-y-2.5">
            {[
              { id: "beginner" as const, title: "🟢 完全新手（刚入门）", desc: "希望稳健为主，优先推荐指数基金和低波动消费龙头" },
              { id: "intermediate" as const, title: "🟡 买过一点（有基础）", desc: "懂基本涨跌，想要攻守兼备的均衡成长组合" },
              { id: "advanced" as const, title: "🔵 资深投资者（熟悉波段）", desc: "追求高成长弹性，敢在深度回调锚点分批抄底" },
            ].map((opt) => {
              const active = experience === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setExperience(opt.id);
                    if (opt.id === "beginner") { setEtfPct(50); setDefPct(30); setTechPct(20); }
                    else if (opt.id === "intermediate") { setEtfPct(35); setDefPct(25); setTechPct(40); }
                    else { setEtfPct(20); setDefPct(20); setTechPct(60); }
                  }}
                  className="w-full text-left rounded-2xl p-4 cursor-pointer transition-all"
                  style={{
                    border: active ? "1.5px solid var(--green)" : "1px solid var(--border)",
                    background: active ? "color-mix(in srgb, var(--green) 12%, transparent)" : "transparent",
                  }}
                >
                  <div className="text-sm font-semibold">{opt.title}</div>
                  <div className="text-xs mt-1" style={{ color: "var(--muted)" }}>{opt.desc}</div>
                </button>
              );
            })}
          </div>
        )}

        {/* Q3: Budget */}
        {step === 3 && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {budgetPresets.map((p) => {
                const localAmt = String(Math.round(p.usd * rate));
                const active = Math.abs((parseFloat(budgetLocal) || 0) - p.usd * rate) < p.usd * rate * 0.1;
                return (
                  <button
                    key={p.usd}
                    type="button"
                    onClick={() => setBudgetLocal(localAmt)}
                    className="rounded-xl px-3 py-3 text-left cursor-pointer"
                    style={{
                      border: active ? "1.5px solid var(--green)" : "1px solid var(--border)",
                      background: active ? "color-mix(in srgb, var(--green) 12%, transparent)" : "transparent",
                    }}
                  >
                    <div className="text-sm font-semibold tabular-nums">{p.label}</div>
                    <div className="text-[11px]" style={{ color: "var(--muted)" }}>≈ ${p.usd.toLocaleString()} USD</div>
                  </button>
                );
              })}
            </div>
            <div className="space-y-1.5">
              <label className="text-xs" style={{ color: "var(--muted)" }}>
                或自定义输入金额（{regCfg.currencyName} {regCfg.symbol}）：
              </label>
              <input
                type="number"
                min="100"
                value={budgetLocal}
                onChange={(e) => setBudgetLocal(e.target.value)}
                className="w-full rounded-xl px-3.5 py-2.5 text-sm tabular-nums bg-transparent outline-none"
                style={{ border: "1px solid var(--border)" }}
                placeholder="输入金额"
              />
              <div className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                按当前实时汇率（1 USD ≈ {rate.toFixed(4)} {regCfg.currency}）折合约 ${Math.round(budgetUsd).toLocaleString()} 美元
              </div>
            </div>
          </div>
        )}

        {/* Q4: Allocation */}
        {step === 4 && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {BUCKET_PRESETS.map((pre) => {
                const active = etfPct === pre.etf && defPct === pre.def && techPct === pre.tech;
                return (
                  <button
                    key={pre.label}
                    type="button"
                    onClick={() => { setEtfPct(pre.etf); setDefPct(pre.def); setTechPct(pre.tech); }}
                    className="rounded-xl p-2.5 text-left cursor-pointer"
                    style={{
                      border: active ? "1.5px solid var(--green)" : "1px solid var(--border)",
                      background: active ? "color-mix(in srgb, var(--green) 12%, transparent)" : "transparent",
                    }}
                  >
                    <div className="text-xs font-semibold">{pre.label}</div>
                    <div className="text-[11px] mt-0.5 tabular-nums" style={{ color: "var(--muted)" }}>
                      {pre.etf}/{pre.def}/{pre.tech}%
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span>📊 指数基金（ETF 如标普500）</span>
                  <div className="inline-flex items-center gap-1">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={etfPct}
                      onChange={(e) => adjustSliders("etf", Number(e.target.value) || 0)}
                      className="w-14 text-right rounded-lg px-2 py-0.5 font-semibold tabular-nums bg-transparent outline-none"
                      style={{ border: "1px solid var(--border)" }}
                    />
                    <span className="font-semibold">%</span>
                  </div>
                </div>
                <input
                  type="range" min={0} max={100} step={1} value={etfPct}
                  onChange={(e) => adjustSliders("etf", Number(e.target.value))}
                  className="w-full accent-emerald-500 h-2 cursor-pointer"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span>🛡️ 防御股（日常消费 / 医疗 / 银行）</span>
                  <div className="inline-flex items-center gap-1">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={defPct}
                      onChange={(e) => adjustSliders("def", Number(e.target.value) || 0)}
                      className="w-14 text-right rounded-lg px-2 py-0.5 font-semibold tabular-nums bg-transparent outline-none"
                      style={{ border: "1px solid var(--border)" }}
                    />
                    <span className="font-semibold">%</span>
                  </div>
                </div>
                <input
                  type="range" min={0} max={100} step={1} value={defPct}
                  onChange={(e) => adjustSliders("def", Number(e.target.value))}
                  className="w-full accent-emerald-500 h-2 cursor-pointer"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span>🚀 科技股（AI / 芯片 / 互联网巨头）</span>
                  <div className="inline-flex items-center gap-1">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={techPct}
                      onChange={(e) => adjustSliders("tech", Number(e.target.value) || 0)}
                      className="w-14 text-right rounded-lg px-2 py-0.5 font-semibold tabular-nums bg-transparent outline-none"
                      style={{ border: "1px solid var(--border)" }}
                    />
                    <span className="font-semibold">%</span>
                  </div>
                </div>
                <input
                  type="range" min={0} max={100} step={1} value={techPct}
                  onChange={(e) => adjustSliders("tech", Number(e.target.value))}
                  className="w-full accent-emerald-500 h-2 cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}

        {/* Q5: Risk & Horizon */}
        {step === 5 && (
          <div className="space-y-2.5">
            {[
              { id: "conservative" as const, title: "🛡️ 求稳睡得着（3 年以上长拿）", desc: "更看重分红、稳健和抗跌，优先大盘 ETF + 消费防御巨头" },
              { id: "balanced" as const, title: "⚖️ 稳中求进（1–3 年中长线）", desc: "能接受正常波动，科技成长与防御消费均衡配置" },
              { id: "aggressive" as const, title: "🚀 追求高成长（敢逢低分批抄底）", desc: "愿意承受较大波动换取更高回报，重仓 AI 与核心科技" },
            ].map((opt) => {
              const active = risk === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRisk(opt.id)}
                  className="w-full text-left rounded-2xl p-4 cursor-pointer transition-all"
                  style={{
                    border: active ? "1.5px solid var(--green)" : "1px solid var(--border)",
                    background: active ? "color-mix(in srgb, var(--green) 12%, transparent)" : "transparent",
                  }}
                >
                  <div className="text-sm font-semibold">{opt.title}</div>
                  <div className="text-xs mt-1" style={{ color: "var(--muted)" }}>{opt.desc}</div>
                </button>
              );
            })}
          </div>
        )}

        {/* Step 6: Tailored Recommendations with optional checkboxes */}
        {step === 6 && (
          <div className="space-y-3">
            <div className="text-xs leading-relaxed" style={{ color: "var(--muted)" }}>
              已按 {regCfg.flag} {regCfg.name}（{regCfg.symbol}）· 预算约 ${Math.round(budgetUsd).toLocaleString()} · 配比 {etfPct}%基金 / {defPct}%防御 / {techPct}%科技 生成方案。勾选你想加入的项目（**不选也可以直接完成**）：
            </div>

            <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
              {picks.map((p) => (
                <div
                  key={p.ticker}
                  className="rounded-2xl p-3 space-y-2"
                  style={{ background: "color-mix(in srgb, var(--fg) 4%, transparent)", border: "1px solid var(--border)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <StockLogo ticker={p.ticker} size={28} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-sm">
                          <StockTitle ticker={p.ticker} />
                          <span
                            className="px-1.5 py-0.5 rounded-full text-[10px] font-medium shrink-0"
                            style={{ background: "color-mix(in srgb, var(--fg) 10%, transparent)", color: "var(--muted)" }}
                          >
                            {p.bucketLabel}
                          </span>
                        </div>
                        <div className="text-[11px] truncate" style={{ color: "var(--muted)" }}>
                          {p.reason}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-xs font-semibold">${p.allocUsd.toLocaleString()}</div>
                      <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                        约 {p.estShares} 股
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 pt-1 text-xs" style={{ borderTop: "1px solid var(--border)" }}>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(favChecked[p.ticker])}
                        onChange={(e) => setFavChecked((prev) => ({ ...prev, [p.ticker]: e.target.checked }))}
                        className="accent-emerald-500 w-3.5 h-3.5"
                      />
                      <span>💰 加入收藏</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(holdChecked[p.ticker])}
                        onChange={(e) => setHoldChecked((prev) => ({ ...prev, [p.ticker]: e.target.checked }))}
                        className="accent-emerald-500 w-3.5 h-3.5"
                      />
                      <span>📈 加入持仓（{p.estShares} 股）</span>
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Footer buttons */}
        <div className="flex items-center justify-between gap-3 pt-1">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s - 1)}
              className="px-4 py-2 rounded-full text-xs font-medium cursor-pointer"
              style={{ border: "1px solid var(--border)", color: "var(--muted)" }}
            >
              ← 上一步
            </button>
          ) : (
            <div />
          )}

          {step < 5 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="px-5 py-2.5 rounded-full text-xs font-semibold cursor-pointer"
              style={{ background: "var(--fg)", color: "var(--bg)" }}
            >
              下一题 →
            </button>
          ) : step === 5 ? (
            <button
              type="button"
              onClick={() => setStep(6)}
              className="px-5 py-2.5 rounded-full text-xs font-semibold cursor-pointer"
              style={{ background: "var(--green)", color: "#0a0a0a" }}
            >
              生成专属推荐 →
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinish}
              className="px-5 py-2.5 rounded-full text-xs font-semibold cursor-pointer"
              style={{ background: "var(--green)", color: "#0a0a0a" }}
            >
              完成并进入主页 ✓
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
