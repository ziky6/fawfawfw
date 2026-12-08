import { NextRequest, NextResponse } from "next/server";
import { LiveStockData } from "@/lib/anchors";
import { fetchResilientQuote } from "@/lib/liveQuote";

export const dynamic = "force-dynamic";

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

  const results = await Promise.all(list.map((sym) => fetchResilientQuote(sym, withNews)));
  const stocks = results.filter((x): x is LiveStockData => x !== null);

  return NextResponse.json({
    stocks,
    updatedAt: new Date().toISOString(),
  });
}
