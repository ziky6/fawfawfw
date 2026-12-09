import { NextRequest, NextResponse } from "next/server";
import { fetchBatchQuotes, fetchResilientQuote } from "@/lib/liveQuote";

export const dynamic = "force-dynamic";

const NO_CACHE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
  "CDN-Cache-Control": "no-store",
  "Netlify-CDN-Cache-Control": "no-store",
  Pragma: "no-cache",
};

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const single = searchParams.get("symbol");
  const multi = searchParams.get("symbols");
  const withNews = searchParams.get("news") === "1";

  if (single) {
    const sym = single.trim().toUpperCase();
    const stock = await fetchResilientQuote(sym, withNews);
    return NextResponse.json(
      {
        stocks: stock ? [stock] : [],
        updatedAt: new Date().toISOString(),
      },
      { headers: NO_CACHE_HEADERS }
    );
  }

  const list = (multi || "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 100);

  if (list.length === 0) {
    return NextResponse.json(
      { stocks: [], updatedAt: new Date().toISOString() },
      { headers: NO_CACHE_HEADERS }
    );
  }

  const { stocks } = await fetchBatchQuotes(list);
  return NextResponse.json(
    {
      stocks,
      updatedAt: new Date().toISOString(),
    },
    { headers: NO_CACHE_HEADERS }
  );
}
