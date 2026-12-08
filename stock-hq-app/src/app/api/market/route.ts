import { NextRequest, NextResponse } from "next/server";
import { evaluateAnchors, round2 } from "@/lib/anchors";
import { DEFENSIVE_UNIVERSE, ETF_UNIVERSE, TECH_UNIVERSE } from "@/lib/defaults";
import { fetchBatchQuotes, fetchGoogleNewsRss } from "@/lib/liveQuote";
import { STOCK_CN_NAMES } from "@/lib/stockMeta";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const holdingsParam = req.nextUrl.searchParams.get("holdings") || "";
  const holdingTickers = holdingsParam
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 10);

  const allSymbols = Array.from(
    new Set([...holdingTickers, ...TECH_UNIVERSE, ...DEFENSIVE_UNIVERSE, ...ETF_UNIVERSE])
  );

  const region = (req.nextUrl.searchParams.get("region") || "CA").trim().toUpperCase();

  let batchRes: Awaited<ReturnType<typeof fetchBatchQuotes>>;
  let feedA: Awaited<ReturnType<typeof fetchGoogleNewsRss>> = [];
  let feedB: Awaited<ReturnType<typeof fetchGoogleNewsRss>> = [];

  if (region === "CN") {
    // China Mainland: native Chinese financial media
    const cnTerms = holdingTickers
      .slice(0, 5)
      .map((tk) => STOCK_CN_NAMES[tk] || tk);
    const holdingsQuery = `(${cnTerms.length > 0 ? cnTerms.join(" OR ") : "英伟达 OR 谷歌 OR 苹果 OR AMD OR 特斯拉"}) 美股 when:1d`;
    const marketQuery = `(美股 OR 纳斯达克 OR 标普500 OR 美联储 OR AI芯片) when:1d`;
    [batchRes, feedA, feedB] = await Promise.all([
      fetchBatchQuotes(allSymbols),
      fetchGoogleNewsRss(holdingsQuery, 8, { lang: "zh", forceSourceType: "cn" }),
      fetchGoogleNewsRss(marketQuery, 8, { lang: "zh", forceSourceType: "cn" }),
    ]);
  } else {
    // Overseas (CA/AU/US/HK/GB): Major authoritative Western newspapers (CNN, NYTimes, Reuters, WSJ, Bloomberg, CNBC, FT, BBC) + X (Twitter) buzz
    const majorQuery = `(site:cnn.com OR site:nytimes.com OR site:reuters.com OR site:bloomberg.com OR site:wsj.com OR site:cnbc.com OR site:ft.com OR site:bbc.com) (stock OR stocks OR "Wall Street" OR Nasdaq OR "S&P 500" OR Fed OR Nvidia OR Tesla OR AMD OR Google OR AI) when:2d`;
    const xQuery = `site:x.com (stock OR Nasdaq OR NVDA OR TSLA OR AMD OR GOOG OR Fed OR earnings OR "Wall Street") when:2d`;
    [batchRes, feedA, feedB] = await Promise.all([
      fetchBatchQuotes(allSymbols),
      fetchGoogleNewsRss(majorQuery, 9, {
        lang: "en",
        forceSourceType: "major",
        requireFinanceKeyword: true,
      }),
      fetchGoogleNewsRss(xQuery, 4, {
        lang: "en",
        forceSourceType: "x",
        requireFinanceKeyword: true,
      }),
    ]);
  }

  const seenNews = new Set<string>();
  const rssNews = [...feedA, ...feedB]
    .filter((item) => {
      const k = (item.originalTitle || item.title)
        .toLowerCase()
        .replace(/[^a-z0-9\u4e00-\u9fa5]/g, "")
        .slice(0, 60);
      if (seenNews.has(k)) return false;
      seenNews.add(k);
      return true;
    })
    .sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0))
    .slice(0, 12);

  const valid = batchRes.stocks;
  const usdToCad = batchRes.usdToCad ?? 1.4254;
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

  // Tag each news item with matching tickers from holdings + market universe
  const news = rssNews.map((item) => {
    const upperTitle = item.title.toUpperCase();
    const matched = allSymbols
      .filter((tk) => tk.length >= 2 && new RegExp(`\\b${tk}\\b`).test(upperTitle))
      .slice(0, 4);
    return { ...item, tickers: matched };
  });

  return NextResponse.json(
    {
      stocks: valid,
      news,
      usdToCad,
      fxRates: batchRes.fxRates,
      dailyAdvice: {
        tag: dailyTag,
        headline: dailyHeadline,
        avgTech: round2(avgTech),
        avgDef: round2(avgDef),
      },
      updatedAt: new Date().toISOString(),
    },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        "CDN-Cache-Control": "no-store",
        "Netlify-CDN-Cache-Control": "no-store",
      },
    }
  );
}
