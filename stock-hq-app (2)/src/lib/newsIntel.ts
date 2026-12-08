export interface NewsImpact {
  bullishTickers: string[];
  bearishTickers: string[];
  impactSummary: string;
}

const NAME_TO_TICKER: [RegExp, string][] = [
  [/\b(nvidia|nvda|jensen huang)\b|英伟达|黄仁勋/i, "NVDA"],
  [/\b(amd|advanced micro devices)\b|超威半导体/i, "AMD"],
  [/\b(google|alphabet|goog|googl)\b|谷歌/i, "GOOG"],
  [/\b(intel|intc)\b|英特尔/i, "INTC"],
  [/\b(sandisk|sndk)\b|闪迪/i, "SNDK"],
  [/\b(apple|aapl)\b|苹果/i, "AAPL"],
  [/\b(microsoft|msft)\b|微软/i, "MSFT"],
  [/\b(tesla|tsla)\b|特斯拉|马斯克/i, "TSLA"],
  [/\b(meta|facebook)\b|脸书/i, "META"],
  [/\b(amazon|amzn)\b|亚马逊/i, "AMZN"],
  [/\b(broadcom|avgo)\b|博通/i, "AVGO"],
  [/\b(tsmc|taiwan semiconductor)\b|台积电/i, "TSM"],
  [/\b(micron)\b|美光/i, "MU"],
  [/\b(qualcomm|qcom)\b|高通/i, "QCOM"],
  [/\b(oracle|orcl)\b|甲骨文/i, "ORCL"],
  [/\b(jpmorgan|jp morgan|jpm)\b|摩根大通/i, "JPM"],
  [/\b(berkshire|buffett)\b|伯克希尔|巴菲特/i, "BRK.B"],
  [/\b(costco|cost)\b|开市客/i, "COST"],
  [/\b(walmart|wmt)\b|沃尔玛/i, "WMT"],
  [/\b(coca-cola|coke)\b|可口可乐/i, "KO"],
  [/\b(unitedhealth|unh)\b|联合健康/i, "UNH"],
  [/\b(s&p\s*500|sp500|voo|spy)\b|标普500|标普/i, "VOO"],
  [/\b(nasdaq|qqq)\b|纳斯达克|纳指/i, "QQQ"],
];

const BULL_WORDS =
  /\b(rise|rises|rally|rallies|surge|surges|jump|jumps|beat|beats|buy|buys|upgrade|upgrades|expands|deal|growth|soar|soars|bullish|outperform|record|boost|rebound|holds rates|cut rates|analysts say no|distances itself|safe|defends)\b|反弹|大涨|上涨|拉升|买入|上调|超预期|利好|合作|扩张|突破|新高|降息|增持|看好|走强|回暖|强劲|跑赢/i;

const BEAR_WORDS =
  /\b(drop|drops|fall|falls|plunge|plunges|slump|woes|scrutiny|jitters|roil|drag|lower|sell|selloff|downgrade|miss|misses|probe|antitrust|tariff|export controls|ban|risk|fear|crash|tumble|decline|cut|warning|late filing)\b|大跌|暴跌|下跌|下挫|领跌|下调|推迟|延迟|审查|触礁|预警|见顶|承压|抛售|利空|收紧|加息|退市|跑输|风险|分歧|不佳|担忧|拖累|困境|重挫/i;

const TRANSLATION_CACHE = new Map<string, string>();

/**
 * Clean noisy Chinese RSS headline wrappers (e.g. "美股讯号 | ... ｜#美股资讯# #特斯拉#").
 */
export function cleanZhHeadline(raw: string): string {
  return raw
    .replace(/^美股讯号\s*[|｜]\s*/g, "")
    .replace(/\s*[|｜]\s*#[^|｜]+$/g, "")
    .replace(/\s*#[^\s#]+#/g, "")
    .replace(/\s+-\s+[^-]+$/, "")
    .trim();
}

/**
 * Batch-translate any remaining English headlines to Simplified Chinese (skips already-Chinese titles).
 */
export async function translateHeadlinesToZh(titles: string[]): Promise<string[]> {
  const cleaned = titles.map(cleanZhHeadline);
  const result = [...cleaned];
  const toTranslateIdx: number[] = [];
  const toTranslateText: string[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const t = cleaned[i];
    if (!t || /[\u4e00-\u9fa5]/.test(t)) continue;
    const cached = TRANSLATION_CACHE.get(t);
    if (cached) {
      result[i] = cached;
    } else {
      toTranslateIdx.push(i);
      toTranslateText.push(t);
    }
  }

  if (toTranslateText.length === 0) return result;

  const storeLine = (j: number, zh: string) => {
    const z = zh.trim();
    if (!z || !/[\u4e00-\u9fa5]/.test(z)) return false;
    result[toTranslateIdx[j]] = z;
    TRANSLATION_CACHE.set(toTranslateText[j], z);
    if (TRANSLATION_CACHE.size > 400) {
      const fk = TRANSLATION_CACHE.keys().next().value;
      if (fk) TRANSLATION_CACHE.delete(fk);
    }
    return true;
  };

  // Tier 1: Google translate gtx batch
  try {
    const joined = toTranslateText.join("\n");
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=${encodeURIComponent(joined)}`;
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      const json: any = await res.json();
      const full = Array.isArray(json?.[0]) ? json[0].map((seg: any) => seg?.[0] || "").join("") : "";
      const lines = full.split("\n");
      let okCount = 0;
      for (let j = 0; j < toTranslateIdx.length; j++) {
        if (storeLine(j, lines[j] || "")) okCount++;
      }
      if (okCount === toTranslateIdx.length) return result;
    }
  } catch {}

  // Tier 2: clients5.google.com batch
  try {
    const missing = toTranslateIdx
      .map((origIdx, j) => ({ j, origIdx, text: toTranslateText[j] }))
      .filter((x) => !/[\u4e00-\u9fa5]/.test(result[x.origIdx]));
    if (missing.length > 0) {
      const joined = missing.map((x) => x.text).join("\n");
      const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=en&tl=zh-CN&q=${encodeURIComponent(joined)}`;
      const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        const json: any = await res.json();
        const full = Array.isArray(json) ? String(json[0] || "") : "";
        const lines = full.split("\n");
        missing.forEach((m, k) => storeLine(m.j, lines[k] || ""));
      }
    }
  } catch {}

  // Tier 3: MyMemory free translation fallback for any still-English lines
  const stillMissing = toTranslateIdx
    .map((origIdx, j) => ({ j, origIdx, text: toTranslateText[j] }))
    .filter((x) => !/[\u4e00-\u9fa5]/.test(result[x.origIdx]))
    .slice(0, 8);
  if (stillMissing.length > 0) {
    await Promise.allSettled(
      stillMissing.map(async (m) => {
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(m.text.slice(0, 260))}&langpair=en|zh-CN`;
        const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(2500) });
        if (!res.ok) return;
        const j: any = await res.json();
        if (j?.responseData?.translatedText) {
          storeLine(m.j, j.responseData.translatedText);
        }
      })
    );
  }

  return result;
}

/**
 * Analyze which stocks a Chinese or English headline is bullish/bearish for (Employee B market impact).
 */
export function analyzeNewsImpact(title: string, extraTickers: string[] = []): NewsImpact {
  const matched = new Set<string>(extraTickers);
  for (const [re, tk] of NAME_TO_TICKER) {
    if (re.test(title)) matched.add(tk);
  }
  const mentioned = Array.from(matched);
  const bullish = new Set<string>();
  const bearish = new Set<string>();

  const hasBull = BULL_WORDS.test(title);
  const hasBear = BEAR_WORDS.test(title);

  if (
    (/nvidia|英伟达/i.test(title) && /\bamd\b|超威/i.test(title)) &&
    /(distances itself|analysts say no|unlike nvidia|划清界限|不同于英伟达)/i.test(title)
  ) {
    bullish.add("AMD");
    bearish.add("NVDA");
  } else if (/(ai jitters|ai trade|nvidia woes|tech selloff|AI担忧|存储板块.*见顶|科技七巨头.*跌)/i.test(title) && hasBear) {
    for (const tk of mentioned) bearish.add(tk);
    if (bearish.size === 0) bearish.add("NVDA");
    bullish.add("KO");
    bullish.add("PG");
    bullish.add("JNJ");
  } else if (/美联储|fed|加息|收紧|降息|利率/i.test(title)) {
    if (/降息|反弹|维持利率|holds rates|cut rates/i.test(title)) {
      bullish.add("VOO");
      bullish.add("QQQ");
    } else if (/加息|收紧|鹰派/i.test(title)) {
      bullish.add("JPM");
      bullish.add("KO");
      bearish.add("QQQ");
    } else {
      bullish.add("VOO");
    }
  } else if (hasBull && !hasBear) {
    for (const tk of mentioned) bullish.add(tk);
    if (bullish.size === 0 && /美股|股市|大盘/.test(title)) bullish.add("VOO");
  } else if (hasBear && !hasBull) {
    for (const tk of mentioned) bearish.add(tk);
    if (bearish.has("NVDA") && !bearish.has("AMD")) bullish.add("AMD");
    if (bearish.size > 0 && bullish.size === 0) bullish.add("KO");
  } else if (hasBull && hasBear) {
    for (const tk of mentioned) bullish.add(tk);
  } else if (mentioned.length > 0) {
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
