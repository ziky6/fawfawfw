import yahooFinance from "yahoo-finance2";
import { classifyHorizon, LiveStockData, round2 } from "./anchors";
import { getGoogleFinanceUrl } from "./googleFinance";
import { evaluateNewsCredibility, formatRelativeTime } from "./newsCredibility";

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

// 20-second in-memory quote cache
const QUOTE_CACHE = new Map<string, { data: LiveStockData; expiresAt: number }>();
const CACHE_TTL_MS = 20_000;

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

/**
 * Primary real-time quote engine: CNBC Batch Quote API.
 * Fetches up to 40 US stocks + CAD= FX in ONE single ~350ms HTTP request.
 * Never rate-limited on Vercel / AWS cloud IPs.
 */
export async function fetchCnbcBatch(
  symbols: string[]
): Promise<{ stocks: Map<string, LiveStockData>; usdToCad: number | null }> {
  const unique = Array.from(
    new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))
  );
  const stocks = new Map<string, LiveStockData>();
  let usdToCad: number | null = null;

  if (unique.length === 0) return { stocks, usdToCad };

  const querySyms = [...unique, "CAD="].join("|");
  const url = `https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${encodeURIComponent(
    querySyms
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
    if (!res.ok) return { stocks, usdToCad };
    const json: any = await res.json();
    const rawList = json?.FormattedQuoteResult?.FormattedQuote;
    const list: any[] = Array.isArray(rawList) ? rawList : rawList ? [rawList] : [];
    const now = Date.now();

    for (const q of list) {
      if (!q || q.code !== 0) continue;
      const sym = String(q.symbol || "").toUpperCase();
      if (sym === "CAD=") {
        const fx = parseNum(q.last);
        if (fx && fx > 0.5 && fx < 3) usdToCad = Math.round(fx * 10000) / 10000;
        continue;
      }

      const regularPrice = parseNum(q.last);
      const extPrice = parseNum(q.ExtendedMktQuote?.last);
      const price = regularPrice ?? extPrice;
      if (!price || price <= 0) continue;

      let dayChg = parseNum(q.change_pct);
      let dayChgAbs = parseNum(q.change);
      if (dayChg === null) {
        dayChg = parseNum(q.ExtendedMktQuote?.change_pct) ?? 0;
        dayChgAbs = parseNum(q.ExtendedMktQuote?.change) ?? 0;
      }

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
      };
      const gfEx = exMap[String(q.exchange || "").toUpperCase()];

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
        googleFinanceUrl: getGoogleFinanceUrl(sym, gfEx),
        preEarnings,
        horizon,
        horizonNote,
        news: [],
        updatedAt: new Date().toISOString(),
      };

      stocks.set(sym, data);
      QUOTE_CACHE.set(`${sym}:basic`, { data, expiresAt: now + CACHE_TTL_MS });
    }
  } catch {
    // Return whatever was parsed
  }

  return { stocks, usdToCad };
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
export async function fetchGoogleNewsRss(
  query: string,
  limit = 8
): Promise<
  {
    title: string;
    publisher?: string;
    link?: string;
    publishedAt?: number;
    time: string;
    credibility: "credible" | "caution" | "unreliable";
    credibilityLabel: string;
    credibilityReason: string;
  }[]
> {
  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
      query
    )}&hl=en-US&gl=US&ceid=US:en`;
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
    while ((m = itemRegex.exec(xml)) !== null && items.length < limit) {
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
        .trim();
      let publisher = (sourceMatch?.[1] || "").replace(/&amp;/g, "&").trim();
      if (!publisher && rawTitle.includes(" - ")) {
        const parts = rawTitle.split(" - ");
        publisher = parts.pop() || "";
        rawTitle = parts.join(" - ");
      }
      if (!rawTitle) continue;
      const tsMs = pubDateMatch?.[1] ? Date.parse(pubDateMatch[1]) : undefined;
      const cred = evaluateNewsCredibility(rawTitle, publisher);
      items.push({
        title: rawTitle,
        publisher: publisher || "Google News",
        link: linkMatch?.[1]?.trim(),
        publishedAt: Number.isFinite(tsMs) ? tsMs : undefined,
        time: formatRelativeTime(Number.isFinite(tsMs) ? tsMs : undefined),
        credibility: cred.credibility,
        credibilityLabel: cred.credibilityLabel,
        credibilityReason: cred.credibilityReason,
      });
    }
    return items;
  } catch {
    return [];
  }
}

/**
 * Batch fetch quotes for multiple tickers in ONE single CNBC request (with 20s cache).
 */
export async function fetchBatchQuotes(
  symbols: string[]
): Promise<{ stocks: LiveStockData[]; usdToCad: number | null }> {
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
  if (missing.length > 0) {
    const batch = await fetchCnbcBatch(missing);
    usdToCad = batch.usdToCad;
    for (const [k, v] of batch.stocks.entries()) {
      resultMap.set(k, v);
    }
  } else {
    // Still grab live FX cheaply if needed
    const fxBatch = await fetchCnbcBatch([]);
    usdToCad = fxBatch.usdToCad;
  }

  const stocks = cleanList
    .map((sym) => resultMap.get(sym))
    .filter((x): x is LiveStockData => Boolean(x));

  return { stocks, usdToCad };
}

/**
 * Single-stock detail fetch: CNBC real-time quote + Google News RSS + optional MA50/MA200 & earnings history.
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

  const [maRes, gNewsRes, summaryRes] = await Promise.allSettled([
    fetchYahooMAs(clean),
    fetchGoogleNewsRss(`${clean} stock`, 3),
    yahooFinance.quoteSummary(clean, { modules: ["earningsHistory", "calendarEvents"] }),
  ]);

  const enriched: LiveStockData = { ...base };

  if (maRes.status === "fulfilled" && maRes.value) {
    enriched.ma50 = maRes.value.ma50;
    enriched.ma200 = maRes.value.ma200;
  }

  if (gNewsRes.status === "fulfilled" && gNewsRes.value.length > 0) {
    enriched.news = gNewsRes.value.slice(0, 3);
  }

  if (summaryRes.status === "fulfilled" && summaryRes.value) {
    const sum: any = summaryRes.value;
    const calDate = sum?.calendarEvents?.earnings?.earningsDate?.[0];
    if (calDate && !enriched.nextEarningsDate) {
      enriched.nextEarningsDate = new Date(calDate).toISOString().slice(0, 10);
    }
    const hist = sum?.earningsHistory?.history || [];
    if (hist.length > 0) {
      enriched.earningsHistory = hist.slice(-4).map((h: any) => {
        const actual = typeof h.epsActual === "number" ? round2(h.epsActual) : null;
        const estimate = typeof h.epsEstimate === "number" ? round2(h.epsEstimate) : null;
        const surprisePct =
          typeof h.surprisePercent === "number" ? round2(h.surprisePercent * 100) : null;
        const beat =
          actual !== null && estimate !== null ? actual >= estimate : (surprisePct ?? 0) >= 0;
        const qDate = h.quarter ? new Date(h.quarter).toISOString().slice(0, 7) : "季度";
        return { quarter: qDate, beat, actual, estimate, surprisePct };
      });
    }
  }

  QUOTE_CACHE.set(cacheKey, { data: enriched, expiresAt: Date.now() + CACHE_TTL_MS });
  return enriched;
}
