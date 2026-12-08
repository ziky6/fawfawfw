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

export function computeSentiment(stock: LiveStockData): {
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

  if (score >= 1) return { label: "看涨", tone: "bull" };
  if (score <= -1) return { label: "看跌", tone: "bear" };
  return { label: "震荡", tone: "neutral" };
}

export function predictTodayMove(
  stock: LiveStockData,
  calMultiplier = 1.0
): {
  pct: number;
  label: string;
  up: boolean;
  formulaNote: string;
} {
  const px = Math.max(0.01, stock.price);
  const range = Math.max(0.01, (stock.high52 || px * 1.2) - (stock.low52 || px * 0.8));
  const rangePct = (range / px) * 100;
  const vol = Math.max(0.55, Math.min(3.6, rangePct / 16));
  const sent = computeSentiment(stock);

  let mag = vol * 0.55;
  if (stock.ma50 && stock.ma50 > 0) {
    mag += Math.min(1.2, Math.abs((px - stock.ma50) / stock.ma50) * 6);
  }
  mag = Math.max(0.4, Math.min(4.8, mag * calMultiplier));

  let pct = 0;
  if (sent.label === "看涨") {
    pct = Math.round(mag * 10) / 10;
  } else if (sent.label === "看跌") {
    pct = -Math.round(mag * 10) / 10;
  } else {
    const tilt = Math.max(-0.6, Math.min(0.6, (stock.dayChg || 0) * 0.25));
    pct = Math.round(tilt * 10) / 10;
  }

  const sign = pct >= 0 ? "+" : "";
  return {
    pct,
    label: `预测 ${sign}${pct.toFixed(1)}%`,
    up: pct >= 0,
    formulaNote: `量化测算（与${sent.label}一致）：波幅 ±${vol.toFixed(1)}% × 均线偏离 × 胜率校准 ${calMultiplier.toFixed(2)}x`,
  };
}
