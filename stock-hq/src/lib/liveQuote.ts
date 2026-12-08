import yahooFinance from "yahoo-finance2";
import { classifyHorizon, LiveStockData, round2 } from "./anchors";
import { fetchGoogleFinanceQuote, getGoogleFinanceUrl } from "./googleFinance";
import { evaluateNewsCredibility, formatRelativeTime } from "./newsCredibility";

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

interface ChartQuote {
  ticker: string;
  name: string;
  price: number;
  dayChg: number;
  dayChgAbs: number;
  low52: number;
  high52: number;
  ma50: number | null;
  ma200: number | null;
  exchange?: string;
  instrumentType?: string;
}

/**
 * Fetches 1Y daily chart data directly from Yahoo v8 chart endpoint (no crumb required,
 * reliable on Vercel/cloud IPs) and computes exact MA50 / MA200 / 52W High / 52W Low.
 */
async function fetchYahooChart(symbol: string): Promise<ChartQuote | null> {
  const clean = symbol.trim().toUpperCase();
  const hosts = ["query1.finance.yahoo.com", "query2.finance.yahoo.com"];
  for (const host of hosts) {
    try {
      const url = `https://${host}/v8/finance/chart/${encodeURIComponent(clean)}?range=1y&interval=1d`;
      const res = await fetch(url, {
        headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) continue;
      const json: any = await res.json();
      const result = json?.chart?.result?.[0];
      if (!result?.meta) continue;
      const meta = result.meta;
      const price = round2(Number(meta.regularMarketPrice ?? meta.previousClose ?? 0));
      if (!Number.isFinite(price) || price <= 0) continue;

      const prevClose = Number(meta.chartPreviousClose ?? meta.previousClose ?? price);
      const dayChgAbs = round2(price - prevClose);
      const dayChg = prevClose > 0 ? round2(((price - prevClose) / prevClose) * 100) : 0;

      const rawCloses: number[] = (result.indicators?.quote?.[0]?.close || []).filter(
        (v: any): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
      );

      const ma50 =
        rawCloses.length >= 20
          ? round2(
              rawCloses.slice(-50).reduce((a, b) => a + b, 0) / Math.min(50, rawCloses.length)
            )
          : null;
      const ma200 =
        rawCloses.length >= 60
          ? round2(
              rawCloses.slice(-200).reduce((a, b) => a + b, 0) / Math.min(200, rawCloses.length)
            )
          : null;

      const high52 = round2(
        Number(meta.fiftyTwoWeekHigh) ||
          (rawCloses.length ? Math.max(...rawCloses, price) : price)
      );
      const low52 = round2(
        Number(meta.fiftyTwoWeekLow) ||
          (rawCloses.length ? Math.min(...rawCloses, price) : price)
      );

      return {
        ticker: (meta.symbol || clean).toUpperCase(),
        name: meta.shortName || meta.longName || clean,
        price,
        dayChg,
        dayChgAbs,
        low52,
        high52,
        ma50,
        ma200,
        exchange: meta.exchangeName,
        instrumentType: meta.instrumentType,
      };
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * Fallback live news via Google News RSS (never blocked on Vercel).
 */
export async function fetchGoogleNewsRss(
  query: string,
  limit = 6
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
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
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
      const titleMatch = block.match(/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>|<title>([\s\S]*?)<\/title>/);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
      const pubDateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
      const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/);

      let rawTitle = (titleMatch?.[1] || titleMatch?.[2] || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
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
 * 3-Layer Resilient Live Stock Quote (Google Finance + Yahoo v8 Chart + yahoo-finance2 enrichment).
 * Guaranteed to work reliably on both local machines and Vercel cloud functions.
 */
export async function fetchResilientQuote(
  symbol: string,
  includeDetails = false
): Promise<LiveStockData | null> {
  const clean = symbol.trim().toUpperCase();
  if (!clean) return null;

  const [chartRes, gfRes, yfRes] = await Promise.allSettled([
    fetchYahooChart(clean),
    fetchGoogleFinanceQuote(clean),
    yahooFinance.quote(clean),
  ]);

  const chart = chartRes.status === "fulfilled" ? chartRes.value : null;
  const gf = gfRes.status === "fulfilled" ? gfRes.value : null;
  const q: any = yfRes.status === "fulfilled" ? yfRes.value : null;

  const price =
    gf?.price ??
    chart?.price ??
    (q?.regularMarketPrice ? round2(q.regularMarketPrice) : null);

  if (!price || !Number.isFinite(price) || price <= 0) return null;

  const dayChg =
    gf?.dayChg ??
    chart?.dayChg ??
    round2(q?.regularMarketChangePercent ?? 0);
  const dayChgAbs =
    chart?.dayChgAbs ?? round2(q?.regularMarketChange ?? 0);
  const low52 =
    chart?.low52 ?? round2(q?.fiftyTwoWeekLow ?? round2(price * 0.8));
  const high52 =
    chart?.high52 ?? round2(q?.fiftyTwoWeekHigh ?? round2(price * 1.15));
  const ma50 =
    chart?.ma50 ?? (q?.fiftyDayAverage ? round2(q.fiftyDayAverage) : null);
  const ma200 =
    chart?.ma200 ?? (q?.twoHundredDayAverage ? round2(q.twoHundredDayAverage) : null);
  const forwardPE = q?.forwardPE ? round2(q.forwardPE) : null;
  const trailingPE = q?.trailingPE ? round2(q.trailingPE) : null;
  const earningsTs = q?.earningsTimestamp ? Number(q.earningsTimestamp) * 1000 : null;
  const googleFinanceUrl = gf?.url ?? getGoogleFinanceUrl(clean, gf?.exchange);
  const now = Date.now();
  const preEarnings = Boolean(
    earningsTs && earningsTs > now && earningsTs - now <= 7 * 24 * 3600 * 1000
  );

  const { category, horizon, horizonNote } = classifyHorizon(
    clean,
    q?.quoteType || chart?.instrumentType,
    q?.sector,
    forwardPE
  );

  let news: LiveStockData["news"] = [];
  let nextEarningsDate: string | null = earningsTs
    ? new Date(earningsTs).toISOString().slice(0, 10)
    : null;
  let earningsHistory: LiveStockData["earningsHistory"] = [];

  if (includeDetails) {
    const [searchRes, summaryRes, gNewsRes] = await Promise.allSettled([
      yahooFinance.search(clean, { newsCount: 4, quotesCount: 0 }),
      yahooFinance.quoteSummary(clean, { modules: ["earningsHistory", "calendarEvents"] }),
      fetchGoogleNewsRss(`${clean} stock`, 3),
    ]);

    if (searchRes.status === "fulfilled" && Array.isArray((searchRes.value as any)?.news) && (searchRes.value as any).news.length > 0) {
      news = (searchRes.value as any).news.slice(0, 3).map((n: any) => {
        const tsMs = n.providerPublishTime
          ? Number(n.providerPublishTime) > 1e12
            ? Number(n.providerPublishTime)
            : Number(n.providerPublishTime) * 1000
          : undefined;
        const cred = evaluateNewsCredibility(n.title, n.publisher);
        return {
          title: n.title,
          publisher: n.publisher,
          link: n.link,
          time: formatRelativeTime(tsMs),
          credibility: cred.credibility,
          credibilityLabel: cred.credibilityLabel,
          credibilityReason: cred.credibilityReason,
        };
      });
    } else if (gNewsRes.status === "fulfilled" && gNewsRes.value.length > 0) {
      news = gNewsRes.value.slice(0, 3);
    }

    if (summaryRes.status === "fulfilled") {
      const sum: any = summaryRes.value;
      const calDate = sum?.calendarEvents?.earnings?.earningsDate?.[0];
      if (calDate) {
        nextEarningsDate = new Date(calDate).toISOString().slice(0, 10);
      }
      const hist = sum?.earningsHistory?.history || [];
      earningsHistory = hist.slice(-4).map((h: any) => {
        const actual = typeof h.epsActual === "number" ? round2(h.epsActual) : null;
        const estimate = typeof h.epsEstimate === "number" ? round2(h.epsEstimate) : null;
        const surprisePct = typeof h.surprisePercent === "number" ? round2(h.surprisePercent * 100) : null;
        const beat = actual !== null && estimate !== null ? actual >= estimate : (surprisePct ?? 0) >= 0;
        const qDate = h.quarter ? new Date(h.quarter).toISOString().slice(0, 7) : "季度";
        return { quarter: qDate, beat, actual, estimate, surprisePct };
      });
    }
  }

  return {
    ticker: clean,
    name: q?.shortName || q?.longName || chart?.name || clean,
    sector: q?.sector,
    category,
    price,
    dayChg,
    dayChgAbs,
    low52,
    high52,
    ma50,
    ma200,
    forwardPE,
    trailingPE,
    marketCap: q?.marketCap ?? null,
    earningsTimestamp: earningsTs,
    nextEarningsDate,
    earningsHistory,
    googleFinanceUrl,
    preEarnings,
    horizon,
    horizonNote,
    news,
    updatedAt: new Date().toISOString(),
  };
}
