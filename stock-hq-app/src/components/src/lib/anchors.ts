import { getUpcomingDeterministicEvents, type UpcomingEvent } from "@/lib/upcomingEvents";

export interface AnchorTier {
  price: number;
  label: string;
}

export interface EarningsQuarter {
  quarter: string;
  beat: boolean;
  actual?: number | null;
  estimate?: number | null;
  surprisePct?: number | null;
}

export interface LiveStockData {
  ticker: string;
  name: string;
  sector?: string;
  category: "tech" | "defensive" | "etf" | "other";
  price: number;
  dayChg: number; // percentage e.g. -5.9
  dayChgAbs: number;
  low52: number;
  high52: number;
  ma50: number | null;
  ma200: number | null;
  forwardPE: number | null;
  trailingPE: number | null;
  marketCap: number | null;
  earningsTimestamp: number | null;
  nextEarningsDate?: string | null;
  earningsHistory?: EarningsQuarter[];
  googleFinanceUrl?: string;
  preEarnings: boolean;
  horizon: string;
  horizonNote: string;
  marketSession?: "盘中" | "夜盘/盘前" | "盘后";
  extendedTime?: string;
  regularClose?: number | null;
  news: {
    title: string;
    publisher?: string;
    link?: string;
    time?: string;
    credibility?: "credible" | "caution" | "unreliable";
    credibilityLabel?: string;
    credibilityReason?: string;
  }[];
  updatedAt: string;
}

export interface EvaluationResult {
  buy1: AnchorTier;
  add1: AnchorTier | null;
  add2: AnchorTier | null;
  fib50: number;
  fib618: number;
  fib786: number;
  verdict: "strong_buy" | "buy" | "wait";
  verdictText: "非常值得买" | "值得买" | "先等等";
  hitBuy1: boolean;
  hitAdd1: boolean;
  hitAdd2: boolean;
  dropOver5: boolean;
  gapPctToBuy1: number;
  summary: string;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Exact 3-anchor pricing engine:
 * 1. Moving Averages (50-day MA, 200-day MA)
 * 2. Fibonacci Retracements from 52W High to 52W Low (50%, 61.8%, 78.6%)
 * 3. 52-Week Low (bottom line; no verified anchors exist below it)
 *
 * Strictly penny-exact (never rounded to whole numbers).
 */
export function evaluateAnchors(stock: LiveStockData): EvaluationResult {
  const high52 = stock.high52 || stock.price;
  const low52 = stock.low52 || stock.price;
  const range = Math.max(high52 - low52, 0.01);

  const fib50 = round2(high52 - range * 0.5);
  const fib618 = round2(high52 - range * 0.618);
  const fib786 = round2(high52 - range * 0.786);

  const candidates: AnchorTier[] = [
    { price: fib50, label: "50% 回撤" },
    { price: fib618, label: "61.8% 回撤" },
    { price: fib786, label: "78.6% 回撤" },
    { price: round2(low52), label: "52 周低点" },
  ];

  if (stock.ma50 && stock.ma50 > low52) {
    candidates.push({ price: round2(stock.ma50), label: "50 日均线" });
  }
  if (stock.ma200 && stock.ma200 > low52) {
    candidates.push({ price: round2(stock.ma200), label: "200 日均线" });
  }

  // Sort descending and merge anchors within 0.8% of each other
  candidates.sort((a, b) => b.price - a.price);
  const deduped: AnchorTier[] = [];
  for (const c of candidates) {
    if (
      deduped.length === 0 ||
      Math.abs(deduped[deduped.length - 1].price - c.price) / c.price > 0.008
    ) {
      deduped.push(c);
    }
  }

  // Build ladder:
  // If price is already below several anchors (e.g. a deep pullback), allow up to 12% above price
  // to show Buy Price + Add-on 1 + Add-on 2 clearly; otherwise start from the nearest support below price.
  const belowOrNear = deduped.filter((a) => a.price <= stock.price * 1.12);
  let tiers: AnchorTier[] = [];
  if (belowOrNear.length > 0) {
    tiers = belowOrNear.slice(0, 3);
  } else {
    tiers = [{ price: round2(low52), label: "52 周低点" }];
  }

  const buy1 = tiers[0];
  const add1 = tiers[1] || null;
  const add2 = tiers[2] || null;

  const dropOver5 = stock.dayChg <= -5.0;
  const hitAdd2 = Boolean(add2 && stock.price <= add2.price);
  const hitAdd1 = Boolean(add1 && stock.price <= add1.price);
  const hitBuy1 = stock.price <= buy1.price;
  const gapPctToBuy1 = ((stock.price - buy1.price) / buy1.price) * 100;

  let verdict: "strong_buy" | "buy" | "wait" = "wait";
  let verdictText: "非常值得买" | "值得买" | "先等等" = "先等等";
  let summary = "";

  if (dropOver5) {
    summary = `今日跌幅 ${stock.dayChg.toFixed(2)}%，触发「一天跌超 5% 就等一天」铁律。今天先不接飞刀，明天稳住再看。`;
  } else if (!hitBuy1) {
    const diff = round2(stock.price - buy1.price);
    summary = `现价 $${stock.price.toFixed(2)} 高于买入价 $${buy1.price.toFixed(2)}（${buy1.label}）约 $${diff.toFixed(2)}，按「到价才买，不到不追」先等等。`;
  } else if ((hitAdd2 || hitAdd1) && !stock.preEarnings) {
    verdict = "strong_buy";
    verdictText = "非常值得买";
    const hit = hitAdd2 && add2 ? { name: "加仓价 2", ...add2 } : { name: "加仓价 1", ...add1! };
    summary = `现价 $${stock.price.toFixed(2)} 已跌至 ${hit.name} $${hit.price.toFixed(2)}（${hit.label}）下方，且今日未跌超 5%。升级为「非常值得买」，本档买 1 股。`;
  } else {
    verdict = "buy";
    verdictText = "值得买";
    const extra =
      stock.preEarnings && (hitAdd1 || hitAdd2)
        ? "（财报前 7 天内按规矩仅买第 1 档）"
        : "";
    summary = `现价 $${stock.price.toFixed(2)} 已触及买入价 $${buy1.price.toFixed(2)}（${buy1.label}），当日未跌超 5%${extra}。结论：值得买，本档买 1 股。`;
  }

  return {
    buy1,
    add1,
    add2,
    fib50,
    fib618,
    fib786,
    verdict,
    verdictText,
    hitBuy1,
    hitAdd1,
    hitAdd2,
    dropOver5,
    gapPctToBuy1,
    summary,
  };
}

export function classifyHorizon(
  ticker: string,
  quoteType?: string,
  sector?: string,
  forwardPE?: number | null
): { horizon: string; horizonNote: string; category: "tech" | "defensive" | "etf" | "other" } {
  const tk = ticker.toUpperCase();
  if (quoteType === "ETF" || ["VOO", "SPY", "QQQ", "SPMO", "SCHD", "VTI"].includes(tk)) {
    return {
      category: "etf",
      horizon: "适合长期",
      horizonNote: "指数 ETF 自动分散风险，适合长期定投拿住",
    };
  }
  const defensiveSectors = ["Consumer Defensive", "Healthcare", "Utilities", "Consumer Staples"];
  if (
    (sector && defensiveSectors.some((s) => sector.includes(s))) ||
    ["JNJ", "PG", "KO", "UNH", "WMT", "COST", "PEP", "MCD"].includes(tk)
  ) {
    return {
      category: "defensive",
      horizon: "适合长期",
      horizonNote: "防御型龙头，现金流稳健、波动低，适合长持",
    };
  }
  const highVol = ["TSLA", "SNDK", "INTC", "PLTR", "COIN", "MSTR", "SMCI"];
  if (highVol.includes(tk) || (forwardPE && forwardPE > 65)) {
    return {
      category: "tech",
      horizon: "偏短期/高波动",
      horizonNote: "高波动或强周期标的，严守锚点分批、不盲目重仓",
    };
  }
  if (
    (sector && (sector.includes("Tech") || sector.includes("Communication"))) ||
    ["GOOG", "GOOGL", "AAPL", "MSFT", "NVDA", "AMD", "AMZN", "META", "AVGO", "TSM"].includes(tk)
  ) {
    return {
      category: "tech",
      horizon: "适合长期",
      horizonNote: "核心科技巨头，按锚点逢低吸纳适合长期持有",
    };
  }
  return {
    category: "other",
    horizon: "中长期观察",
    horizonNote: "结合估值与财报节奏按锚点分批配置",
  };
}

export function computeSentiment(
  stock: LiveStockData,
  mode: "us" | "ashare" = "us"
): {
  label: "看涨" | "看跌" | "震荡";
  tone: "bull" | "bear" | "neutral";
} {
  let score = 0;
  if (stock.ma50 && stock.price >= stock.ma50) score += 1;
  else if (stock.ma50 && stock.price < stock.ma50 * 0.96) score -= 1;

  if (stock.ma200 && stock.price >= stock.ma200) score += 1;
  else if (stock.ma200 && stock.price < stock.ma200 * 0.96) score -= 1;

  if (stock.dayChg >= 1.0) score += 1;
  else if (stock.dayChg <= -3.0) score -= 1;

  // Gentle stability guard: if an imminent high-impact deterministic event (FOMC/Earnings) is <= 1 day away
  // and technical score is merely borderline (±1 with mild intraday move), keep 震荡 to avoid whipsaw flips.
  if (Math.abs(score) === 1 && Math.abs(stock.dayChg || 0) < 1.2) {
    const ev = getUpcomingDeterministicEvents(stock, mode);
    if (ev.hasImminentHighImpact && ev.events.some((e) => e.daysAway <= 1)) {
      return { label: "震荡", tone: "neutral" };
    }
  }

  if (score >= 1) return { label: "看涨", tone: "bull" };
  if (score <= -1) return { label: "看跌", tone: "bear" };
  return { label: "震荡", tone: "neutral" };
}

export interface HourlyPrediction {
  pct: number;
  label: string;
  tomorrowLabel: string;
  up: boolean;
  hourSlot: string;
  nextRecalcMins: number;
  events: UpcomingEvent[];
  eventSummary: string;
  formulaNote: string;
}

/**
 * Refined hourly-recomputed tomorrow open-to-open prediction:
 * Core = 6-factor quantitative math (52w vol, MA50/MA200 slopes, hyperbolic 52w position,
 * intraday momentum, hourly session weight, stability calibration) × deterministic upcoming events modifier (0.88-1.12x).
 */
export function predictTodayMove(
  stock: LiveStockData,
  calMultiplier = 1.0,
  mode: "us" | "ashare" = "us",
  now: Date = new Date()
): HourlyPrediction {
  const px = Math.max(0.01, stock.price);
  const hi = Math.max(px, stock.high52 || px * 1.2);
  const lo = Math.min(px, stock.low52 || px * 0.8);
  const range = Math.max(0.01, hi - lo);
  const rangePct = (range / px) * 100;

  // 1. Annualized-to-daily volatility proxy from 52w amplitude
  const vol = Math.max(0.45, Math.min(3.5, rangePct / 17.5));
  const sent = computeSentiment(stock, mode);

  // 2. MA50 & MA200 structural deviation factors
  const ma50Gap = stock.ma50 && stock.ma50 > 0 ? Math.abs((px - stock.ma50) / stock.ma50) : 0;
  const ma200Gap = stock.ma200 && stock.ma200 > 0 ? Math.abs((px - stock.ma200) / stock.ma200) : 0;

  // 3. 52-week mean-reversion position factor
  const pos52 = Math.max(0, Math.min(1, (px - lo) / range));
  const reversionAdj =
    sent.label === "看涨"
      ? pos52 < 0.3 ? 1.12 : pos52 > 0.85 ? 0.86 : 1.0
      : sent.label === "看跌"
      ? pos52 > 0.78 ? 1.12 : pos52 < 0.22 ? 0.86 : 1.0
      : 1.0;

  // 4. Intraday momentum reinforcement (smoothly bounded)
  const momBoost = 1 + Math.max(-0.18, Math.min(0.22, Math.abs(stock.dayChg || 0) * 0.045));

  // 5. Hourly session refinement (recalculates at every top-of-the-hour HH:00)
  const hr = now.getHours();
  const hourSlot = `${String(hr).padStart(2, "0")}:00`;
  const nextRecalcMins = Math.max(1, 60 - now.getMinutes());
  // Late-session / close hours carry slightly stronger overnight continuation signal than early-morning noise
  const hourWeight = hr >= 14 && hr <= 17 ? 1.04 : hr >= 9 && hr <= 11 ? 0.97 : 1.0;

  // 6. Deterministic upcoming calendar events modifier (0.88x - 1.12x; math remains primary)
  const upcoming = getUpcomingDeterministicEvents(stock, mode, now);

  let mag =
    (vol * 0.44 + Math.min(0.55, ma50Gap * 2.4) + Math.min(0.35, ma200Gap * 1.1)) *
    reversionAdj *
    momBoost *
    hourWeight *
    calMultiplier *
    upcoming.modifier;

  mag = Math.max(0.35, Math.min(4.8, mag));

  let pct = 0;
  if (sent.label === "看涨") {
    pct = Math.round(mag * 10) / 10;
  } else if (sent.label === "看跌") {
    pct = -Math.round(mag * 10) / 10;
  } else {
    const tilt = Math.max(-0.5, Math.min(0.5, (stock.dayChg || 0) * 0.22)) * upcoming.modifier;
    pct = Math.round(tilt * 10) / 10;
  }

  const sign = pct >= 0 ? "+" : "";
  return {
    pct,
    label: `预测 ${sign}${pct.toFixed(1)}%`,
    tomorrowLabel: `明日预测 ${sign}${pct.toFixed(1)}%`,
    up: pct >= 0,
    hourSlot,
    nextRecalcMins,
    events: upcoming.events,
    eventSummary: upcoming.summary,
    formulaNote: `每小时精细重算（${hourSlot}）：日均波幅 ±${vol.toFixed(1)}% × 均线/52周分位 × 校准 ${calMultiplier.toFixed(2)}x × 必然事件 ${upcoming.modifier.toFixed(2)}x`,
  };
}

export interface SellTargetPlan {
  shortSellPrice: number;
  shortSellPct: number;
  shortStopPrice: number;
  shortStopPct: number;
  shortStatus: string;
  shortTriggered: boolean;
  shortFormula: string;
  longSellPrice: number;
  longSellPct: number;
  longTrimPrice: number;
  longTrimPct: number;
  longStatus: string;
  longTriggered: boolean;
  longFormula: string;
}

/**
 * Formula-driven Sell Targets separating Short-Term Swing Sell vs Long-Term Valuation/Trend Sell.
 */
export function computeSellTargets(
  stock: LiveStockData,
  avgCost?: number | null,
  mode: "us" | "ashare" = "us"
): SellTargetPlan {
  const px = Math.max(0.01, stock.price);
  const hi = Math.max(px, stock.high52 || px * 1.18);
  const lo = Math.min(px, stock.low52 || px * 0.82);
  const range = Math.max(0.01, hi - lo);
  const vol = Math.max(0.55, Math.min(3.5, ((range / px) * 100) / 18));
  const ma50 = stock.ma50 && stock.ma50 > 0 ? stock.ma50 : px;
  const ma200 = stock.ma200 && stock.ma200 > 0 ? stock.ma200 : ma50;
  const curr = mode === "ashare" ? "¥" : "$";

  // 1. Short-term Swing Sell Target (1–4 weeks):
  // Combines 2.6x daily volatility swing target & MA50 upper envelope, capped realistically near 52w high resistance
  const swingStep = Math.max(0.045, Math.min(0.14, (vol * 2.6) / 100));
  let shortSellRaw = Math.max(px * (1 + swingStep), ma50 * 1.075);
  if (hi > px * 1.03) {
    shortSellRaw = Math.min(shortSellRaw, hi * 0.992);
  }
  if (avgCost && avgCost > 0 && px >= avgCost) {
    shortSellRaw = Math.max(shortSellRaw, avgCost * 1.08);
  }
  const shortSellPrice = Math.round(shortSellRaw * 100) / 100;
  const shortSellPct = ((shortSellPrice - px) / px) * 100;

  // Short-term defense stop-loss line
  const stopDrop = Math.max(0.04, Math.min(0.09, (vol * 1.9) / 100));
  const shortStopPrice = Math.round(Math.min(px * (1 - stopDrop), ma50 * 0.965) * 100) / 100;
  const shortStopPct = ((shortStopPrice - px) / px) * 100;

  const shortTriggered = px >= hi * 0.965 || (stock.ma50 !== null && px >= ma50 * 1.12);
  const shortStatus = shortTriggered
    ? "已进入短线超买/止盈区，可先卖出 30%–50% 锁利"
    : `未到短线阻力，涨至 ${curr}${shortSellPrice.toFixed(2)} 附近可做波段高抛`;

  const shortFormula = `公式：max(现价×(1+${(swingStep * 100).toFixed(1)}%), 50日线×1.075) 并参考52周高点阻力`;

  // 2. Long-term Trend/Valuation Sell Target (1–3 years):
  // Uses Fibonacci 1.272 extension of 52w range + 200-day trend expansion + category compounding ceiling
  const fib1272 = lo + range * 1.272;
  const catMult =
    stock.category === "etf" ? 1.24 : stock.category === "defensive" ? 1.2 : 1.34;
  const ma200Mult = stock.category === "etf" ? 1.26 : 1.38;
  let longSellRaw = Math.max(fib1272, px * catMult, ma200 * ma200Mult, shortSellPrice * 1.16);

  const pe = stock.forwardPE || stock.trailingPE;
  const peOverheated = Boolean(pe && pe > 55 && stock.category !== "etf");
  if (peOverheated) {
    // Tighten long-term target slightly when valuation is already stretched
    longSellRaw = Math.max(shortSellPrice * 1.12, longSellRaw * 0.92);
  }
  const longSellPrice = Math.round(longSellRaw * 100) / 100;
  const longSellPct = ((longSellPrice - px) / px) * 100;

  // First long-term trim milestone (halfway to long target)
  const longTrimPrice = Math.round(((shortSellPrice + longSellPrice) / 2) * 100) / 100;
  const longTrimPct = ((longTrimPrice - px) / px) * 100;

  const longTriggered = peOverheated && px >= hi * 0.94;
  const longStatus =
    stock.category === "etf"
      ? `宽基 ETF 建议长期持有复利；仅在突破 ${curr}${longSellPrice.toFixed(2)} 或仓位超 35% 时做再平衡减仓`
      : longTriggered
      ? `估值偏热（PE ${pe?.toFixed(1)}x）且近高位，建议分 3 批逐步兑现长线利润`
      : `长线拿稳：突破 ${curr}${longTrimPrice.toFixed(2)} 先减 1/3，冲至 ${curr}${longSellPrice.toFixed(2)} 分批止盈`;

  const longFormula = `公式：max(52周 Fib 1.272 扩展 ${curr}${fib1272.toFixed(2)}, 200日线×${ma200Mult.toFixed(2)}, 现价×${catMult.toFixed(2)})${
    peOverheated ? " × 高估值收敛 0.92" : ""
  }`;

  return {
    shortSellPrice,
    shortSellPct,
    shortStopPrice,
    shortStopPct,
    shortStatus,
    shortTriggered,
    shortFormula,
    longSellPrice,
    longSellPct,
    longTrimPrice,
    longTrimPct,
    longStatus,
    longTriggered,
    longFormula,
  };
}

