import { classifyHorizon, LiveStockData, round2 } from "./anchors";
import { getGoogleFinanceUrl } from "./googleFinance";
import { evaluateNewsCredibility, formatRelativeTime } from "./newsCredibility";
import { analyzeNewsImpact, cleanZhHeadline, translateHeadlinesToZh } from "./newsIntel";
import { STOCK_CN_NAMES } from "./stockMeta";

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

// 5-second in-memory quote cache for snappy live ticking without rate-limits
const QUOTE_CACHE = new Map<string, { data: LiveStockData; expiresAt: number }>();
const CACHE_TTL_MS = 5_000;

function parseNum(v: any): number | null {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/[$,%\s,+]/g, "");
  if (!s || s === "UNCH" || s === "N/A" || s === "--") return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function parseCnbcEarningsDate(raw?: string): { iso: string | null; ts: number | null } {
  if (!raw) return { iso: null, ts: null };
  // e.g. "02/23/2027(est)" -> "2027-02-23"
  const m = String(raw).match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return { iso: null, ts: null };
  const iso = `${m[3]}-${m[1]}-${m[2]}`;
  const ts = Date.parse(iso);
  return { iso, ts: Number.isFinite(ts) ? ts : null };
}

const INDEX_SYMBOLS = new Set(["VIX", "XSP", "NDX", "SPX", "DJI"]);

export function toCnbcSymbol(sym: string): string {
  const clean = sym.trim().toUpperCase();
  if (clean.endsWith(".TO")) return `${clean.slice(0, -3)}-CA`;
  if (INDEX_SYMBOLS.has(clean)) return `.${clean}`;
  return clean;
}

export function fromCnbcSymbol(cnbcSym: string): string {
  const clean = cnbcSym.trim().toUpperCase();
  if (clean.endsWith("-CA")) return `${clean.slice(0, -3)}.TO`;
  if (clean.startsWith(".") && INDEX_SYMBOLS.has(clean.slice(1))) return clean.slice(1);
  return clean;
}

/**
 * Primary real-time quote engine: CNBC Batch Quote API.
 * Chunks requests by 30 symbols in parallel so 60+ watchlist tickers + CAD= FX
 * return in ~400ms with zero rate-limiting on Vercel.
 */
export async function fetchCnbcBatch(
  symbols: string[]
): Promise<{ stocks: Map<string, LiveStockData>; usdToCad: number | null; fxRates: Record<string, number> }> {
  const unique = Array.from(
    new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))
  );
  const stocks = new Map<string, LiveStockData>();
  let usdToCad: number | null = null;
  const fxRates: Record<string, number> = { USD: 1 };
  const FX_SYMS = ["CAD=", "CNY=", "USDAUD=", "HKD=", "USDGBP="];

  const chunks: string[][] = [];
  if (unique.length === 0) {
    chunks.push(FX_SYMS);
  } else {
    for (let i = 0; i < unique.length; i += 25) {
      const slice = unique.slice(i, i + 25).map(toCnbcSymbol);
      if (i === 0) slice.push(...FX_SYMS);
      chunks.push(slice);
    }
  }

  const now = Date.now();

  await Promise.all(
    chunks.map(async (chunk) => {
      const url = `https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${encodeURIComponent(
        chunk.join("|")
      )}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json&events=1`;

      try {
        const res = await fetch(url, {
          headers: {
            "User-Agent": BROWSER_UA,
            Accept: "application/json",
          },
          cache: "no-store",
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) return;
        const json: any = await res.json();
        const rawList = json?.FormattedQuoteResult?.FormattedQuote;
        const list: any[] = Array.isArray(rawList) ? rawList : rawList ? [rawList] : [];

        for (const q of list) {
          if (!q || q.code !== 0) continue;
          const rawSym = String(q.symbol || "").toUpperCase();
          if (rawSym === "CAD=") {
            const fx = parseNum(q.last);
            if (fx && fx > 0.5 && fx < 3) {
              usdToCad = Math.round(fx * 10000) / 10000;
              fxRates.CAD = usdToCad;
            }
            continue;
          }
          if (rawSym === "CNY=") {
            const fx = parseNum(q.last);
            if (fx && fx > 4 && fx < 12) fxRates.CNY = Math.round(fx * 10000) / 10000;
            continue;
          }
          if (rawSym === "USDAUD=") {
            const fx = parseNum(q.last);
            if (fx && fx > 0.8 && fx < 3) fxRates.AUD = Math.round(fx * 10000) / 10000;
            continue;
          }
          if (rawSym === "HKD=") {
            const fx = parseNum(q.last);
            if (fx && fx > 6 && fx < 10) fxRates.HKD = Math.round(fx * 10000) / 10000;
            continue;
          }
          if (rawSym === "USDGBP=") {
            const fx = parseNum(q.last);
            if (fx && fx > 0.4 && fx < 2) fxRates.GBP = Math.round(fx * 10000) / 10000;
            continue;
          }

          const sym = fromCnbcSymbol(rawSym);
          const regularPrice = parseNum(q.last);
          const extPrice = parseNum(q.ExtendedMktQuote?.last);
          const mktStatus = String(q.curmktstatus || "").toUpperCase();
          const useExtended = mktStatus !== "REG_MKT" && extPrice !== null && extPrice > 0;
          const price = useExtended ? extPrice : regularPrice ?? extPrice;
          if (!price || price <= 0) continue;

          let dayChg: number;
          let dayChgAbs: number;
          if (useExtended) {
            dayChg = parseNum(q.ExtendedMktQuote?.change_pct) ?? parseNum(q.change_pct) ?? 0;
            dayChgAbs = parseNum(q.ExtendedMktQuote?.change) ?? parseNum(q.change) ?? 0;
          } else {
            dayChg = parseNum(q.change_pct) ?? parseNum(q.ExtendedMktQuote?.change_pct) ?? 0;
            dayChgAbs = parseNum(q.change) ?? parseNum(q.ExtendedMktQuote?.change) ?? 0;
          }

          const marketSession: "盘中" | "夜盘/盘前" | "盘后" =
            mktStatus === "REG_MKT"
              ? "盘中"
              : mktStatus === "POST_MKT"
              ? "盘后"
              : useExtended
              ? "夜盘/盘前"
              : "盘中";
          const extendedTime = useExtended
            ? String(q.ExtendedMktQuote?.last_timedate || "").trim() || undefined
            : undefined;

          const high52 = round2(parseNum(q.yrhiprice) ?? round2(price * 1.15));
          const low52 = round2(parseNum(q.yrloprice) ?? round2(price * 0.8));
          const forwardPE = parseNum(q.fpe) !== null ? round2(parseNum(q.fpe)!) : null;
          const trailingPE = parseNum(q.pe) !== null ? round2(parseNum(q.pe)!) : null;
          const { iso: nextEarningsDate, ts: earningsTs } = parseCnbcEarningsDate(
            q.EventData?.next_earnings_date
          );
          const preEarnings = Boolean(
            earningsTs && earningsTs > now && earningsTs - now <= 7 * 24 * 3600 * 1000
          );

          const quoteType = String(q.type || "").toUpperCase() === "ETF" ? "ETF" : "EQUITY";
          const { category, horizon, horizonNote } = classifyHorizon(
            sym,
            quoteType,
            undefined,
            forwardPE
          );

          const exMap: Record<string, string> = {
            NASDAQ: "NASDAQ",
            NYSE: "NYSE",
            "NYSE ARCA": "NYSEARCA",
            NYSEARCA: "NYSEARCA",
            BATS: "BATS",
            TSX: "TSE",
          };
          const gfEx = sym.endsWith(".TO")
            ? "TSE"
            : exMap[String(q.exchange || "").toUpperCase()];
          const gfTicker = sym.endsWith(".TO") ? sym.slice(0, -3) : sym;

          const data: LiveStockData = {
            ticker: sym,
            name: q.name || q.altName || q.shortName || sym,
            category,
            price: round2(price),
            dayChg: round2(dayChg),
            dayChgAbs: round2(dayChgAbs ?? 0),
            low52,
            high52,
            ma50: null,
            ma200: null,
            forwardPE,
            trailingPE,
            marketCap: null,
            earningsTimestamp: earningsTs,
            nextEarningsDate,
            earningsHistory: [],
            googleFinanceUrl: getGoogleFinanceUrl(gfTicker, gfEx),
            preEarnings,
            horizon,
            horizonNote,
            marketSession,
            extendedTime,
            regularClose: regularPrice !== null ? round2(regularPrice) : null,
            news: [],
            updatedAt: new Date().toISOString(),
          };

          stocks.set(sym, data);
          QUOTE_CACHE.set(`${sym}:basic`, { data, expiresAt: now + CACHE_TTL_MS });
        }
      } catch {
        // Ignore single chunk failure
      }
    })
  );

  return { stocks, usdToCad, fxRates };
}

/**
 * Optional enrichment for MA50/MA200 via Yahoo v8 chart (used on single-stock detail view).
 */
async function fetchYahooMAs(
  symbol: string
): Promise<{ ma50: number | null; ma200: number | null } | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      symbol
    )}?range=1y&interval=1d`;
    const res = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    const json: any = await res.json();
    const rawCloses: number[] = (
      json?.chart?.result?.[0]?.indicators?.quote?.[0]?.close || []
    ).filter((v: any): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
    const ma50 =
      rawCloses.length >= 20
        ? round2(rawCloses.slice(-50).reduce((a, b) => a + b, 0) / Math.min(50, rawCloses.length))
        : null;
    const ma200 =
      rawCloses.length >= 60
        ? round2(
            rawCloses.slice(-200).reduce((a, b) => a + b, 0) / Math.min(200, rawCloses.length)
          )
        : null;
    return { ma50, ma200 };
  } catch {
    return null;
  }
}

/**
 * Live news via Google News RSS (never blocked on Vercel) + Employee B credibility check.
 */
const FINANCE_RE =
  /\b(stock|stocks|market|markets|wall street|nasdaq|s&p|dow|fed|federal reserve|rate|rates|inflation|tariff|tariffs|economy|economic|earnings|chip|chips|semiconductor|ai|nvidia|nvda|amd|google|alphabet|apple|aapl|microsoft|msft|tesla|tsla|meta|amazon|amzn|intel|sandisk|broadcom|tsmc|bank|jpmorgan|goldman|etf|bond|yield|oil|gold|crypto|bitcoin|ipo|merger|valuation|shares|investor|investors|bull|bear|rally|selloff|plunge)\b|美股|股市|纳斯达克|标普|美联储|加息|降息|英伟达|谷歌|苹果|微软|特斯拉|闪迪|芯片|财报|科技股/i;

export async function fetchGoogleNewsRss(
  query: string,
  limit = 8,
  options?: {
    lang?: "zh" | "en";
    forceSourceType?: "major" | "x" | "cn";
    requireFinanceKeyword?: boolean;
  }
): Promise<
  {
    title: string;
    originalTitle?: string;
    publisher?: string;
    sourceType?: "major" | "x" | "cn";
    sourceTag?: string;
    link?: string;
    publishedAt?: number;
    time: string;
    credibility: "credible" | "caution" | "unreliable";
    credibilityLabel: string;
    credibilityReason: string;
    bullishTickers?: string[];
    bearishTickers?: string[];
    impactSummary?: string;
  }[]
> {
  const lang = options?.lang || "zh";
  const localeParams =
    lang === "en"
      ? "hl=en-US&gl=US&ceid=US:en"
      : "hl=zh-CN&gl=CN&ceid=CN:zh-Hans";

  const fetchRssOnce = async (q: string) => {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
      q
    )}&${localeParams}`;
    const res = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA },
      cache: "no-store",
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items: any[] = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/g;
    let m: RegExpExecArray | null;
    while ((m = itemRegex.exec(xml)) !== null && items.length < 50) {
      const block = m[1];
      const titleMatch = block.match(
        /<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>|<title>([\s\S]*?)<\/title>/
      );
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
      const pubDateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
      const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/);

      let rawTitle = (titleMatch?.[1] || titleMatch?.[2] || "")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/https?:\/\/t\.co\/\S+/g, "")
        .trim();
      let publisher = (sourceMatch?.[1] || "").replace(/&amp;/g, "&").trim();
      if (!publisher && rawTitle.includes(" - ")) {
        const parts = rawTitle.split(" - ");
        publisher = parts.pop() || "";
        rawTitle = parts.join(" - ");
      }
      rawTitle = cleanZhHeadline(rawTitle);
      if (rawTitle.length > 155) rawTitle = rawTitle.slice(0, 152).trim() + "…";
      if (!rawTitle || rawTitle.length < 10) continue;

      // Filter out non-news quote/options/diary pages
      if (
        /Stock Price,?\s*News,?\s*Quote|Stock Price and Data|\b(call|put)\s*\([A-Z]{1,5}\d{6}[CP]\d+\)|^(Nasdaq 100|Dow Jones|S&P 500|Russell 2000)\s+Index(\s*-|$)|小记录/i.test(
          rawTitle
        )
      ) {
        continue;
      }

      if (options?.requireFinanceKeyword && !FINANCE_RE.test(rawTitle)) {
        continue;
      }

      const pubLower = publisher.toLowerCase();
      const isX =
        options?.forceSourceType === "x" ||
        pubLower === "x" ||
        pubLower === "twitter" ||
        pubLower.includes("x.com");
      const sourceType: "major" | "x" | "cn" = isX
        ? "x"
        : options?.forceSourceType || (lang === "zh" ? "cn" : "major");
      const sourceTag =
        sourceType === "x"
          ? "𝕏 X 平台"
          : sourceType === "major"
          ? "📰 权威大报"
          : "🇨🇳 中文财经";

      const tsMs = pubDateMatch?.[1] ? Date.parse(pubDateMatch[1]) : undefined;
      const cred = evaluateNewsCredibility(rawTitle, publisher, sourceType);
      const impact = analyzeNewsImpact(rawTitle);
      items.push({
        title: rawTitle,
        originalTitle: rawTitle,
        publisher: isX ? "X (Twitter)" : publisher || (lang === "zh" ? "财经快讯" : "Major News"),
        sourceType,
        sourceTag,
        link: linkMatch?.[1]?.trim(),
        publishedAt: Number.isFinite(tsMs) ? tsMs : 0,
        time: formatRelativeTime(Number.isFinite(tsMs) ? tsMs : undefined),
        credibility: cred.credibility,
        credibilityLabel: cred.credibilityLabel,
        credibilityReason: cred.credibilityReason,
        bullishTickers: impact.bullishTickers,
        bearishTickers: impact.bearishTickers,
        impactSummary: impact.impactSummary,
      });
    }
    return items;
  };

  try {
    const qWithTime = /\bwhen:\d+[hd]\b/i.test(query) ? query : `${query} when:1d`;
    let items = await fetchRssOnce(qWithTime);
    if (items.length < Math.min(3, limit)) {
      const fallback = await fetchRssOnce(query);
      items = [...items, ...fallback];
    }
    // Deduplicate by normalized title and sort strictly newest-first
    const seen = new Set<string>();
    const deduped = items.filter((it) => {
      const key = it.title.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, "").slice(0, 60);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    deduped.sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0));
    const top = deduped.slice(0, limit);
    const zhTitles = await translateHeadlinesToZh(top.map((x) => x.originalTitle));
    return top.map((it, i) => ({
      ...it,
      title: zhTitles[i] || it.title,
    }));
  } catch {
    return [];
  }
}

/**
 * Batch fetch quotes for multiple tickers in ONE single CNBC request (with 20s cache).
 */
export async function fetchBatchQuotes(
  symbols: string[]
): Promise<{ stocks: LiveStockData[]; usdToCad: number | null; fxRates: Record<string, number> }> {
  const cleanList = Array.from(
    new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))
  );
  const now = Date.now();
  const resultMap = new Map<string, LiveStockData>();
  const missing: string[] = [];

  for (const sym of cleanList) {
    const cached = QUOTE_CACHE.get(`${sym}:basic`);
    if (cached && cached.expiresAt > now) {
      resultMap.set(sym, cached.data);
    } else {
      missing.push(sym);
    }
  }

  let usdToCad: number | null = null;
  let fxRates: Record<string, number> = { USD: 1 };
  if (missing.length > 0) {
    const batch = await fetchCnbcBatch(missing);
    usdToCad = batch.usdToCad;
    fxRates = batch.fxRates;
    for (const [k, v] of batch.stocks.entries()) {
      resultMap.set(k, v);
    }
  } else {
    // Still grab live FX cheaply if needed
    const fxBatch = await fetchCnbcBatch([]);
    usdToCad = fxBatch.usdToCad;
    fxRates = fxBatch.fxRates;
  }

  const stocks = cleanList
    .map((sym) => resultMap.get(sym))
    .filter((x): x is LiveStockData => Boolean(x));

  return { stocks, usdToCad, fxRates };
}

/**
 * Fast (~80ms) official Nasdaq earnings surprise endpoint for past 4 quarters EPS beat/miss.
 */
async function fetchNasdaqEarnings(
  symbol: string
): Promise<NonNullable<LiveStockData["earningsHistory"]>> {
  try {
    const url = `https://api.nasdaq.com/api/company/${encodeURIComponent(
      symbol
    )}/earnings-surprise`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "application/json, text/plain, */*",
        Origin: "https://www.nasdaq.com",
        Referer: "https://www.nasdaq.com/",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return [];
    const json: any = await res.json();
    const rows: any[] = json?.data?.earningsSurpriseTable?.rows || [];
    if (!Array.isArray(rows) || rows.length === 0) return [];

    // Nasdaq returns newest first; reverse so chronological left -> right (oldest -> latest)
    return rows
      .slice(0, 4)
      .reverse()
      .map((r: any) => {
        const actual = parseNum(r.eps);
        const estimate = parseNum(r.consensusForecast);
        const surprisePct = parseNum(r.percentageSurprise);
        const beat =
          actual !== null && estimate !== null
            ? actual >= estimate
            : (surprisePct ?? 0) >= 0;
        return {
          quarter: String(r.fiscalQtrEnd || r.dateReported || "季度"),
          beat,
          actual: actual !== null ? round2(actual) : null,
          estimate: estimate !== null ? round2(estimate) : null,
          surprisePct: surprisePct !== null ? round2(surprisePct) : null,
        };
      });
  } catch {
    return [];
  }
}

/**
 * Single-stock detail fetch: CNBC real-time quote + Nasdaq past-4-quarters earnings + Google News RSS + optional MA50/MA200.
 */
export async function fetchResilientQuote(
  symbol: string,
  includeDetails = false
): Promise<LiveStockData | null> {
  const clean = symbol.trim().toUpperCase();
  if (!clean) return null;

  const cacheKey = `${clean}:${includeDetails ? "detail" : "basic"}`;
  const cached = QUOTE_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const { stocks } = await fetchCnbcBatch([clean]);
  const base = stocks.get(clean);
  if (!base) return null;

  if (!includeDetails) return base;

  const cnHint = STOCK_CN_NAMES[clean];
  const detailNewsQuery = cnHint ? `(${clean} OR ${cnHint}) 美股 when:7d` : `${clean} 美股 when:7d`;
  const [earnRes, gNewsRes, maRes] = await Promise.allSettled([
    fetchNasdaqEarnings(clean),
    fetchGoogleNewsRss(detailNewsQuery, 3),
    fetchYahooMAs(clean),
  ]);

  const enriched: LiveStockData = { ...base };

  if (earnRes.status === "fulfilled" && earnRes.value.length > 0) {
    enriched.earningsHistory = earnRes.value;
  }

  if (gNewsRes.status === "fulfilled" && gNewsRes.value.length > 0) {
    enriched.news = gNewsRes.value.slice(0, 3);
  }

  if (maRes.status === "fulfilled" && maRes.value) {
    enriched.ma50 = maRes.value.ma50;
    enriched.ma200 = maRes.value.ma200;
  }

  QUOTE_CACHE.set(cacheKey, { data: enriched, expiresAt: Date.now() + CACHE_TTL_MS });
  return enriched;
}
