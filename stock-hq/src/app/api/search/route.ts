import { NextRequest, NextResponse } from "next/server";
import yahooFinance from "yahoo-finance2";
import { LiveStockData } from "@/lib/anchors";
import { fetchResilientQuote } from "@/lib/liveQuote";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const q = (new URL(req.url).searchParams.get("q") || "").trim();
  if (!q) {
    return NextResponse.json({ stocks: [] });
  }

  let symbols: string[] = [];
  try {
    const res: any = await yahooFinance.search(q, { quotesCount: 8, newsCount: 0 });
    symbols = (res?.quotes || [])
      .filter((item: any) => item.symbol && (item.quoteType === "EQUITY" || item.quoteType === "ETF"))
      .map((item: any) => String(item.symbol).toUpperCase())
      .slice(0, 6);
  } catch {
    symbols = [];
  }

  if (symbols.length === 0) {
    // Fallback: query direct ticker symbol via resilient Yahoo v8 + Google Finance
    const cleanSym = q.toUpperCase().replace(/[^A-Z0-9.-]/g, "");
    if (cleanSym) symbols = [cleanSym];
  }

  const fetched = await Promise.all(symbols.map((sym) => fetchResilientQuote(sym, false)));

  return NextResponse.json({
    stocks: fetched.filter((x): x is LiveStockData => x !== null),
    updatedAt: new Date().toISOString(),
  });
}
