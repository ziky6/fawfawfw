import { NextRequest, NextResponse } from "next/server";
import yahooFinance from "yahoo-finance2";
import { classifyHorizon, LiveStockData, round2 } from "@/lib/anchors";
import { fetchGoogleFinanceQuote, getGoogleFinanceUrl } from "@/lib/googleFinance";
import { evaluateNewsCredibility, formatRelativeTime } from "@/lib/newsCredibility";

export const dynamic = "force-dynamic";

async function fetchOneQuote(symbol: string, includeNews: boolean): Promise<LiveStockData | null> {
  try {
    const [qRes, gfRes] = await Promise.allSettled([
      yahooFinance.quote(symbol),
      fetchGoogleFinanceQuote(symbol),
    ]);
    const q: any = qRes.status === "fulfilled" ? qRes.value : null;
    const gf = gfRes.status === "fulfilled" ? gfRes.value : null;
    if (!q?.regularMarketPrice && !gf?.price) return null;

    const price = gf?.price ?? round2(q.regularMarketPrice);
    const dayChg = gf?.dayChg ?? round2(q?.regularMarketChangePercent ?? 0);
    const dayChgAbs = round2(q?.regularMarketChange ?? 0);
    const low52 = round2(q?.fiftyTwoWeekLow ?? price);
    const high52 = round2(q?.fiftyTwoWeekHigh ?? price);
    const ma50 = q?.fiftyDayAverage ? round2(q.fiftyDayAverage) : null;
    const ma200 = q?.twoHundredDayAverage ? round2(q.twoHundredDayAverage) : null;
    const forwardPE = q?.forwardPE ? round2(q.forwardPE) : null;
    const trailingPE = q?.trailingPE ? round2(q.trailingPE) : null;
    const earningsTs = q?.earningsTimestamp ? Number(q.earningsTimestamp) * 1000 : null;
    const googleFinanceUrl = gf?.url ?? getGoogleFinanceUrl(symbol);
    const now = Date.now();
    const preEarnings = Boolean(
      earningsTs && earningsTs > now && earningsTs - now <= 7 * 24 * 3600 * 1000
    );

    const { category, horizon, horizonNote } = classifyHorizon(
      q?.symbol || symbol,
      q?.quoteType,
      q?.sector,
      forwardPE
    );

    let news: LiveStockData["news"] = [];
    let nextEarningsDate: string | null = earningsTs
      ? new Date(earningsTs).toISOString().slice(0, 10)
      : null;
    let earningsHistory: LiveStockData["earningsHistory"] = [];

    if (includeNews) {
      const [searchRes, summaryRes] = await Promise.allSettled([
        yahooFinance.search(symbol, { newsCount: 4, quotesCount: 0 }),
        yahooFinance.quoteSummary(symbol, { modules: ["earningsHistory", "calendarEvents"] }),
      ]);

      if (searchRes.status === "fulfilled") {
        const s: any = searchRes.value;
        news = (s?.news || []).slice(0, 3).map((n: any) => {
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
      ticker: (q?.symbol || symbol).toUpperCase(),
      name: q?.shortName || q?.longName || symbol.toUpperCase(),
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
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const single = searchParams.get("symbol");
  const multi = searchParams.get("symbols");
  const withNews = searchParams.get("news") === "1";

  const list = single
    ? [single.trim().toUpperCase()]
    : (multi || "")
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
        .slice(0, 30);

  if (list.length === 0) {
    return NextResponse.json({ stocks: [], updatedAt: new Date().toISOString() });
  }

  const results = await Promise.all(list.map((sym) => fetchOneQuote(sym, withNews)));
  const stocks = results.filter((x): x is LiveStockData => x !== null);

  return NextResponse.json({
    stocks,
    updatedAt: new Date().toISOString(),
  });
}
