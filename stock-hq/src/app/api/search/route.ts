import { NextRequest, NextResponse } from "next/server";
import yahooFinance from "yahoo-finance2";
import { classifyHorizon, LiveStockData, round2 } from "@/lib/anchors";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const q = (new URL(req.url).searchParams.get("q") || "").trim();
  if (!q) {
    return NextResponse.json({ stocks: [] });
  }

  try {
    const res: any = await yahooFinance.search(q, { quotesCount: 8, newsCount: 0 });
    const symbols: string[] = (res?.quotes || [])
      .filter((item: any) => item.symbol && (item.quoteType === "EQUITY" || item.quoteType === "ETF"))
      .map((item: any) => String(item.symbol).toUpperCase())
      .slice(0, 6);

    if (symbols.length === 0) {
      // Fallback: try direct symbol quote
      symbols.push(q.toUpperCase());
    }

    const fetched = await Promise.all(
      symbols.map(async (sym): Promise<LiveStockData | null> => {
        try {
          const quote: any = await yahooFinance.quote(sym);
          if (!quote || !quote.regularMarketPrice) return null;
          const price = round2(quote.regularMarketPrice);
          const forwardPE = quote.forwardPE ? round2(quote.forwardPE) : null;
          const earningsTs = quote.earningsTimestamp ? Number(quote.earningsTimestamp) * 1000 : null;
          const now = Date.now();
          const { category, horizon, horizonNote } = classifyHorizon(
            quote.symbol || sym,
            quote.quoteType,
            quote.sector,
            forwardPE
          );
          return {
            ticker: (quote.symbol || sym).toUpperCase(),
            name: quote.shortName || quote.longName || sym,
            sector: quote.sector,
            category,
            price,
            dayChg: round2(quote.regularMarketChangePercent ?? 0),
            dayChgAbs: round2(quote.regularMarketChange ?? 0),
            low52: round2(quote.fiftyTwoWeekLow ?? price),
            high52: round2(quote.fiftyTwoWeekHigh ?? price),
            ma50: quote.fiftyDayAverage ? round2(quote.fiftyDayAverage) : null,
            ma200: quote.twoHundredDayAverage ? round2(quote.twoHundredDayAverage) : null,
            forwardPE,
            trailingPE: quote.trailingPE ? round2(quote.trailingPE) : null,
            marketCap: quote.marketCap ?? null,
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

    return NextResponse.json({
      stocks: fetched.filter((x): x is LiveStockData => x !== null),
      updatedAt: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json({ stocks: [], updatedAt: new Date().toISOString() });
  }
}
