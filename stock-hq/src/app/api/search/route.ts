import { NextRequest, NextResponse } from "next/server";
import yahooFinance from "yahoo-finance2";
import { fetchBatchQuotes } from "@/lib/liveQuote";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const q = (new URL(req.url).searchParams.get("q") || "").trim();
  if (!q) {
    return NextResponse.json({ stocks: [] });
  }

  let symbols: string[] = [];
  const directSym = q.toUpperCase().replace(/[^A-Z0-9.-]/g, "");
  if (directSym && directSym.length <= 6) {
    symbols.push(directSym);
  }

  try {
    const res: any = await yahooFinance.search(q, { quotesCount: 6, newsCount: 0 });
    const found: string[] = (res?.quotes || [])
      .filter((item: any) => item.symbol && (item.quoteType === "EQUITY" || item.quoteType === "ETF"))
      .map((item: any) => String(item.symbol).toUpperCase())
      .slice(0, 6);
    for (const s of found) {
      if (!symbols.includes(s)) symbols.push(s);
    }
  } catch {
    // Direct ticker still works via CNBC even if Yahoo search is rate-limited
  }

  const { stocks } = await fetchBatchQuotes(symbols.slice(0, 8));

  return NextResponse.json({
    stocks,
    updatedAt: new Date().toISOString(),
  });
}
