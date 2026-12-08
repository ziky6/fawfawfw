import { NextRequest, NextResponse } from "next/server";
import yahooFinance from "yahoo-finance2";
import { classifyHorizon, evaluateAnchors, LiveStockData, round2 } from "@/lib/anchors";
import { DEFENSIVE_UNIVERSE, ETF_UNIVERSE, TECH_UNIVERSE } from "@/lib/defaults";
import { evaluateNewsCredibility, formatRelativeTime } from "@/lib/newsCredibility";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const holdingsParam = req.nextUrl.searchParams.get("holdings") || "";
  const holdingTickers = holdingsParam
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 8);

  const allSymbols = Array.from(new Set([...TECH_UNIVERSE, ...DEFENSIVE_UNIVERSE, ...ETF_UNIVERSE]));

  const quotes = await Promise.all(
    allSymbols.map(async (sym): Promise<LiveStockData | null> => {
      try {
        const q: any = await yahooFinance.quote(sym);
        if (!q || !q.regularMarketPrice) return null;
        const price = round2(q.regularMarketPrice);
        const forwardPE = q.forwardPE ? round2(q.forwardPE) : null;
        const earningsTs = q.earningsTimestamp ? Number(q.earningsTimestamp) * 1000 : null;
        const now = Date.now();
        const { category, horizon, horizonNote } = classifyHorizon(
          q.symbol || sym,
          q.quoteType,
          q.sector,
          forwardPE
        );
        return {
          ticker: (q.symbol || sym).toUpperCase(),
          name: q.shortName || q.longName || sym,
          sector: q.sector,
          category,
          price,
          dayChg: round2(q.regularMarketChangePercent ?? 0),
          dayChgAbs: round2(q.regularMarketChange ?? 0),
          low52: round2(q.fiftyTwoWeekLow ?? price),
          high52: round2(q.fiftyTwoWeekHigh ?? price),
          ma50: q.fiftyDayAverage ? round2(q.fiftyDayAverage) : null,
          ma200: q.twoHundredDayAverage ? round2(q.twoHundredDayAverage) : null,
          forwardPE,
          trailingPE: q.trailingPE ? round2(q.trailingPE) : null,
          marketCap: q.marketCap ?? null,
          earningsTimestamp: earningsTs,
          preEarnings: Boolean(
            earningsTs && earningsTs > now && earningsTs - now <= 7 * 24 * 3600 * 1000
          ),
          horizon,
          horizonNote,
          news: [],
          updatedAt: new Date().toISOString(),
        };
      } catch {
        return null;
      }
    })
  );

  const valid = quotes.filter((x): x is LiveStockData => x !== null);
  const tech = valid.filter((s) => s.category === "tech");
  const defensive = valid.filter((s) => s.category === "defensive");

  // Compute crisp one-sentence daily market advice
  const avgTech = tech.length ? tech.reduce((a, b) => a + b.dayChg, 0) / tech.length : 0;
  const avgDef = defensive.length ? defensive.reduce((a, b) => a + b.dayChg, 0) / defensive.length : 0;
  const dropOver5Count = valid.filter((s) => s.dayChg <= -5).length;
  const strongBuys = valid.filter((s) => evaluateAnchors(s).verdict === "strong_buy");
  const normalBuys = valid.filter((s) => evaluateAnchors(s).verdict === "buy");

  let dailyHeadline = "今天市场平稳，按锚点耐心等待，不到价不追。";
  let dailyTag = "只需等待";

  if (dropOver5Count >= 2) {
    dailyHeadline = "科技/芯片大跌先等一天，防御股不追高，只小步买已到锚点标的。";
    dailyTag = "跌超5%等一天";
  } else if (avgTech <= -1.5 && avgDef >= 0) {
    dailyHeadline = "科技回调、防御抗跌，优先关注到价的防御股或按锚分批吸纳。";
    dailyTag = "偏向防御";
  } else if (strongBuys.length > 0) {
    dailyHeadline = `已有 ${strongBuys.length} 只跌到加仓价（非常值得买），按规矩每档买 1 股。`;
    dailyTag = "有深度买点";
  } else if (normalBuys.length > 0) {
    dailyHeadline = `有 ${normalBuys.length} 只触及买入价，控制节奏每档买 1 股，其余继续等。`;
    dailyTag = "按锚低吸";
  }

  // Pull live market + user holdings news & run Employee B credibility verification
  const newsQueries = [
    holdingTickers.length > 0 ? holdingTickers.slice(0, 5).join(" ") : "NVDA GOOG INTC AMD SNDK",
    "AAPL MSFT JNJ SPY stock market",
  ];

  let news: {
    title: string;
    publisher?: string;
    link?: string;
    tickers: string[];
    publishedAt?: number;
    time: string;
    credibility: "credible" | "caution" | "unreliable";
    credibilityLabel: string;
    credibilityReason: string;
  }[] = [];

  try {
    const newsResults = await Promise.allSettled(
      newsQueries.map((q) => yahooFinance.search(q, { newsCount: 8, quotesCount: 0 }))
    );
    const seen = new Set<string>();
    const rawItems: any[] = [];
    for (const r of newsResults) {
      if (r.status === "fulfilled" && Array.isArray((r.value as any)?.news)) {
        for (const n of (r.value as any).news) {
          const key = (n.title || "").trim().toLowerCase();
          if (!key || seen.has(key)) continue;
          seen.add(key);
          rawItems.push(n);
        }
      }
    }

    rawItems.sort((a, b) => (Number(b.providerPublishTime) || 0) - (Number(a.providerPublishTime) || 0));

    news = rawItems.slice(0, 8).map((n: any) => {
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
        tickers: (n.relatedTickers || []).slice(0, 4),
        publishedAt: tsMs,
        time: formatRelativeTime(tsMs),
        credibility: cred.credibility,
        credibilityLabel: cred.credibilityLabel,
        credibilityReason: cred.credibilityReason,
      };
    });
  } catch {
    news = [];
  }

  // Fetch live USD/CAD exchange rate
  let usdToCad = 1.4254;
  try {
    const fx: any = await yahooFinance.quote("USDCAD=X");
    if (fx?.regularMarketPrice) usdToCad = Math.round(fx.regularMarketPrice * 10000) / 10000;
  } catch {}

  return NextResponse.json({
    stocks: valid,
    news,
    usdToCad,
    dailyAdvice: {
      tag: dailyTag,
      headline: dailyHeadline,
      avgTech: round2(avgTech),
      avgDef: round2(avgDef),
    },
    updatedAt: new Date().toISOString(),
  });
}
