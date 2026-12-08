import { NextRequest, NextResponse } from "next/server";
import { STOCK_DOMAINS } from "@/lib/stockMeta";

export const dynamic = "force-dynamic";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

async function fetchImage(url: string): Promise<{ body: ArrayBuffer; contentType: string } | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "image/svg+xml,image/png,image/*,*/*;q=0.8" },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const ct = res.headers.get("content-type") || "image/png";
    if (!ct.startsWith("image/")) return null;
    const body = await res.arrayBuffer();
    if (body.byteLength < 60) return null;
    return { body, contentType: ct };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const symbol = (req.nextUrl.searchParams.get("symbol") || "").trim().toUpperCase().slice(0, 16);
  const domainParam = (req.nextUrl.searchParams.get("domain") || "").trim().toLowerCase().slice(0, 80);

  const candidates: string[] = [];
  if (symbol) {
    candidates.push(`https://assets.parqet.com/logos/symbol/${encodeURIComponent(symbol)}?format=svg`);
    candidates.push(`https://financialmodelingprep.com/image-stock/${encodeURIComponent(symbol)}.png`);
    const mappedDomain = STOCK_DOMAINS[symbol];
    if (mappedDomain) {
      candidates.push(`https://icon.horse/icon/${encodeURIComponent(mappedDomain)}`);
    }
  }
  if (domainParam && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(domainParam)) {
    candidates.push(`https://icon.horse/icon/${encodeURIComponent(domainParam)}`);
  }

  for (const url of candidates) {
    const img = await fetchImage(url);
    if (img) {
      return new NextResponse(img.body, {
        status: 200,
        headers: {
          "Content-Type": img.contentType,
          "Cache-Control": "public, max-age=604800, s-maxage=604800, stale-while-revalidate=86400",
        },
      });
    }
  }

  return new NextResponse(null, { status: 404 });
}
