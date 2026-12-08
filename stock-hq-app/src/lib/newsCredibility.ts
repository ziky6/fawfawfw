export type CredibilityLevel = "credible" | "caution" | "unreliable";

export interface NewsCredibilityResult {
  credibility: CredibilityLevel;
  credibilityLabel: "可信" | "存疑/传闻" | "不可信/标题党";
  credibilityReason: string;
}

const TIER1_PUBLISHERS = [
  "cnn",
  "cnn business",
  "the new york times",
  "new york times",
  "nytimes",
  "reuters",
  "bloomberg",
  "wall street journal",
  "wsj",
  "financial times",
  "cnbc",
  "associated press",
  "ap news",
  "ap finance",
  "barron's",
  "barrons",
  "dow jones",
  "marketwatch",
  "bbc",
  "sec",
  "investor's business daily",
  "yahoo finance",
  "the economist",
  "forbes",
  "fortune",
];

const OPINION_OR_BLOG_PUBLISHERS = [
  "motley fool",
  "seeking alpha",
  "benzinga",
  "investorplace",
  "zacks",
  "tipranks",
  "gurufocus",
  "24/7 wall st",
  "insider monkey",
  "simply wall st",
  "barchart",
  "thestreet",
  "stocknews",
  "fxempire",
  "marketbeat",
  "coinpedia",
  "cryptopotato",
];

const PAID_WIRE_PUBLISHERS = [
  "globenewswire",
  "accesswire",
  "pr newswire",
  "business wire",
  "newswire",
];

const FAKE_OR_CLICKBAIT_PATTERNS: RegExp[] = [
  /\b(10x|100x|1000%|500%|guaranteed|millionaire|billionaire maker|not investment advice|yolo)\b/i,
  /\b(secret stock|buy now before|last chance|crash tomorrow|next nvidia|next tesla|urgent alert|shocking truth|wall street doesn't want you to know)\b/i,
  /\b(skyrocket|to the moon|explosive gains|get rich|free money|can't lose|absolutely insane)\b/i,
  /(暴涨\s*10\s*倍|必涨|稳赚|明天崩盘|绝密内幕|惊天大瓜|再不买就晚了|散户快跑|主力拉升|百倍股|内部消息)/,
  /!{2,}|\?{2,}|🚨/,
];

const RUMOR_OR_SPECULATION_PATTERNS: RegExp[] = [
  /\b(rumor|rumour|reportedly|sources say|unconfirmed|leaked|speculation|whispers|could soar|might crash|may be eyeing|allegedly|chatter)\b/i,
  /(传闻|据称|小道消息|未证实|网传|疑似|或将|爆料|猜测)/,
];

export function evaluateNewsCredibility(
  title: string,
  publisher?: string,
  sourceType?: "major" | "x" | "cn"
): NewsCredibilityResult {
  const t = (title || "").trim();
  const pubRaw = (publisher || "").trim();
  const pub = pubRaw.toLowerCase();

  const isX = sourceType === "x" || pub === "x" || pub === "twitter" || pub.includes("x.com");
  const isTier1 = !isX && TIER1_PUBLISHERS.some((p) => pub.includes(p));
  const isOpinion = OPINION_OR_BLOG_PUBLISHERS.some((p) => pub.includes(p));
  const isPaidWire = PAID_WIRE_PUBLISHERS.some((p) => pub.includes(p));

  const hasClickbait = FAKE_OR_CLICKBAIT_PATTERNS.some((rx) => rx.test(t));
  const hasRumor = RUMOR_OR_SPECULATION_PATTERNS.some((rx) => rx.test(t));

  // Count excessive ALL-CAPS hype words in English titles (e.g. "URGENT CRASH BUY NOW")
  const allCapsWords = (t.match(/\b[A-Z]{4,}\b/g) || []).filter(
    (w) => !["NVDA", "GOOG", "GOOGL", "AAPL", "MSFT", "TSLA", "AMZN", "META", "INTC", "SNDK", "SPMO", "NAND", "DRAM", "FOMC", "USPS", "NYSE", "NASDAQ", "AI", "CEO", "CFO", "ETF", "SEC", "FED", "CPI", "GDP", "EPS", "USD", "CAD", "CNBC", "WSJ", "NDTV", "SEMI"].includes(w)
  );
  const excessiveCaps = allCapsWords.length >= 3;

  // 0. Special strict audit for X (Twitter) social platform posts
  if (isX) {
    if (hasClickbait || excessiveCaps || /\b(calls|puts|bought \$|sold \$)\b/i.test(t)) {
      return {
        credibility: "unreliable",
        credibilityLabel: "不可信/标题党",
        credibilityReason: "来源：𝕏 X 平台社交发帖，含夸张/情绪化或个人晒单措辞，未经权威报社核实，切勿据此交易",
      };
    }
    return {
      credibility: "caution",
      credibilityLabel: "存疑/传闻",
      credibilityReason: "来源：𝕏 X 平台实时动态，属社交媒体消息，需与 CNN / NYTimes / 路透等权威大报交叉核实真假",
    };
  }

  // 1. High-risk / Unreliable / Clickbait
  if (hasClickbait || excessiveCaps) {
    return {
      credibility: "unreliable",
      credibilityLabel: "不可信/标题党",
      credibilityReason: pubRaw
        ? `含夸张/诱导措辞（来源：${pubRaw}），极可能为标题党或情绪炒作，切勿据此交易`
        : "含夸张/诱导措辞且缺少正规信源，高度不可信，切勿据此交易",
    };
  }

  if (!pubRaw && hasRumor) {
    return {
      credibility: "unreliable",
      credibilityLabel: "不可信/标题党",
      credibilityReason: "匿名或未知来源的传闻消息，未经任何权威媒体核实",
    };
  }

  if (isPaidWire && hasRumor) {
    return {
      credibility: "unreliable",
      credibilityLabel: "不可信/标题党",
      credibilityReason: `付费通稿渠道（${pubRaw}）叠加未经证实措辞，可信度低`,
    };
  }

  // 2. Caution / Rumor / Opinion
  if (hasRumor) {
    return {
      credibility: "caution",
      credibilityLabel: "存疑/传闻",
      credibilityReason: isTier1
        ? `虽由权威大报 ${pubRaw} 报道，但属「据称/传闻/未证实」阶段，需等官方落地`
        : `消息含传闻或推测性质（${pubRaw || "未知来源"}），尚未经官方确认`,
    };
  }

  if (isOpinion) {
    return {
      credibility: "caution",
      credibilityLabel: "存疑/传闻",
      credibilityReason: `观点/自媒体专栏（${pubRaw}），偏主观预测而非硬核财报事实`,
    };
  }

  if (isPaidWire) {
    return {
      credibility: "caution",
      credibilityLabel: "存疑/传闻",
      credibilityReason: `商业公关通稿（${pubRaw}），内容偏向单方宣传，需交叉核实`,
    };
  }

  // 3. Credible
  if (isTier1) {
    return {
      credibility: "credible",
      credibilityLabel: "可信",
      credibilityReason: `国际权威大报信源（${pubRaw}），经过正规采编核实，事实表述清晰`,
    };
  }

  // Unknown publisher without red flags -> moderate caution
  if (!pubRaw) {
    return {
      credibility: "caution",
      credibilityLabel: "存疑/传闻",
      credibilityReason: "未标注明确媒体来源，建议结合官方公告核实",
    };
  }

  return {
    credibility: "credible",
    credibilityLabel: "可信",
    credibilityReason: `常规财经媒体（${pubRaw}），暂未发现标题党或造假特征`,
  };
}

export function formatRelativeTime(timestampMs?: number | null): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return "刚刚";
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return "刚刚";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}小时前`;
  const d = new Date(timestampMs);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}
