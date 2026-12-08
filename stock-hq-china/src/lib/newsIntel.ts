export interface NewsImpact {
  bullishTickers: string[];
  bearishTickers: string[];
  impactSummary: string;
}

const NAME_TO_TICKER: [RegExp, string][] = [
  [/\b(nvidia|nvda|jensen huang)\b/i, "NVDA"],
  [/\b(amd|advanced micro devices)\b/i, "AMD"],
  [/\b(google|alphabet|goog|googl)\b/i, "GOOG"],
  [/\b(intel|intc)\b/i, "INTC"],
  [/\b(sandisk|sndk)\b/i, "SNDK"],
  [/\b(apple|aapl)\b/i, "AAPL"],
  [/\b(microsoft|msft)\b/i, "MSFT"],
  [/\b(tesla|tsla)\b/i, "TSLA"],
  [/\b(meta|facebook)\b/i, "META"],
  [/\b(amazon|amzn)\b/i, "AMZN"],
  [/\b(broadcom|avgo)\b/i, "AVGO"],
  [/\b(tsmc|taiwan semiconductor)\b/i, "TSM"],
  [/\b(micron)\b/i, "MU"],
  [/\b(qualcomm|qcom)\b/i, "QCOM"],
  [/\b(oracle|orcl)\b/i, "ORCL"],
  [/\b(jpmorgan|jp morgan|jpm)\b/i, "JPM"],
  [/\b(berkshire|buffett)\b/i, "BRK.B"],
  [/\b(costco|cost)\b/i, "COST"],
  [/\b(walmart|wmt)\b/i, "WMT"],
  [/\b(coca-cola|coke)\b/i, "KO"],
  [/\b(unitedhealth|unh)\b/i, "UNH"],
  [/\b(s&p\s*500|sp500|voo|spy)\b/i, "VOO"],
  [/\b(nasdaq|qqq)\b/i, "QQQ"],
];

const BULL_WORDS =
  /\b(rise|rises|rally|rallies|surge|surges|jump|jumps|beat|beats|buy|buys|upgrade|upgrades|expands|deal|growth|soar|soars|bullish|outperform|record|boost|rebound|holds rates|cut rates|analysts say no|distances itself|safe|defends)\b/i;

const BEAR_WORDS =
  /\b(drop|drops|fall|falls|plunge|plunges|slump|woes|scrutiny|jitters|roil|drag|lower|sell|selloff|downgrade|miss|misses|probe|antitrust|tariff|export controls|ban|risk|fear|crash|tumble|decline|cut|warning|late filing)\b/i;

const TRANSLATION_CACHE = new Map<string, string>();

/**
 * Batch-translate English news headlines to Simplified Chinese in 1 single fast call (~300ms) with memory cache.
 */
export async function translateHeadlinesToZh(titles: string[]): Promise<string[]> {
  const cleaned = titles.map((t) => t.replace(/\s+-\s+[^-]+$/, "").trim());
  const result = [...cleaned];
  const toTranslateIdx: number[] = [];
  const toTranslateText: string[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const t = cleaned[i];
    if (!t || /[\u4e00-\u9fa5]/.test(t)) continue; // already Chinese
    const cached = TRANSLATION_CACHE.get(t);
    if (cached) {
      result[i] = cached;
    } else {
      toTranslateIdx.push(i);
      toTranslateText.push(t);
    }
  }

  if (toTranslateText.length === 0) return result;

  try {
    const joined = toTranslateText.join("\n");
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=${encodeURIComponent(
      joined
    )}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return result;
    const json: any = await res.json();
    const full = Array.isArray(json?.[0]) ? json[0].map((seg: any) => seg?.[0] || "").join("") : "";
    const lines = full.split("\n");
    for (let j = 0; j < toTranslateIdx.length; j++) {
      const zh = (lines[j] || "").trim();
      if (zh) {
        result[toTranslateIdx[j]] = zh;
        TRANSLATION_CACHE.set(toTranslateText[j], zh);
        if (TRANSLATION_CACHE.size > 400) {
          const firstKey = TRANSLATION_CACHE.keys().next().value;
          if (firstKey) TRANSLATION_CACHE.delete(firstKey);
        }
      }
    }
  } catch {
    // Fallback to original title if translation times out
  }
  return result;
}

/**
 * Analyze which stocks a headline is bullish/bearish for (Employee B market impact).
 */
export function analyzeNewsImpact(englishTitle: string, extraTickers: string[] = []): NewsImpact {
  const matched = new Set<string>(extraTickers);
  for (const [re, tk] of NAME_TO_TICKER) {
    if (re.test(englishTitle)) matched.add(tk);
  }
  const mentioned = Array.from(matched);
  const bullish = new Set<string>();
  const bearish = new Set<string>();

  const hasBull = BULL_WORDS.test(englishTitle);
  const hasBear = BEAR_WORDS.test(englishTitle);

  // Special nuanced case: Nvidia scrutiny/woes while AMD distances itself / analysts say no
  if (/nvidia/i.test(englishTitle) && /\bamd\b/i.test(englishTitle) && /(distances itself|analysts say no|unlike nvidia|problem like nvidia)/i.test(englishTitle)) {
    bullish.add("AMD");
    bearish.add("NVDA");
  } else if (/(ai jitters|ai trade|nvidia woes|tech selloff)/i.test(englishTitle) && hasBear) {
    // AI / tech jitters -> bearish for AI chips, bullish rotation for defensive stocks
    for (const tk of mentioned) bearish.add(tk);
    if (bearish.size === 0) bearish.add("NVDA");
    bullish.add("KO");
    bullish.add("PG");
    bullish.add("JNJ");
  } else if (/holds rates|rate cut|fed/i.test(englishTitle)) {
    bullish.add("VOO");
    bullish.add("QQQ");
    if (/holds rates/i.test(englishTitle)) bullish.add("JPM");
  } else if (hasBull && !hasBear) {
    for (const tk of mentioned) bullish.add(tk);
  } else if (hasBear && !hasBull) {
    for (const tk of mentioned) bearish.add(tk);
    // If a single chip/AI stock plunges/faces scrutiny, note defensive shelter
    if (bearish.has("NVDA") && !bearish.has("AMD")) bullish.add("AMD");
  } else if (hasBull && hasBear) {
    // Mixed headline (e.g. "Is Sandisk a Buy After Its Plunge?") -> contrarian watch / split
    for (const tk of mentioned) bullish.add(tk);
  } else if (mentioned.length > 0) {
    // Neutral market recap mentioning index/stocks
    for (const tk of mentioned.slice(0, 2)) bullish.add(tk);
  }

  const bullArr = Array.from(bullish).slice(0, 3);
  const bearArr = Array.from(bearish).slice(0, 3);

  const parts: string[] = [];
  if (bullArr.length > 0) parts.push(`利好：${bullArr.join("、")}`);
  if (bearArr.length > 0) parts.push(`利空/承压：${bearArr.join("、")}`);
  const impactSummary =
    parts.length > 0 ? parts.join(" · ") : "大盘中性快讯，按锚点耐心观察";

  return {
    bullishTickers: bullArr,
    bearishTickers: bearArr,
    impactSummary,
  };
}
