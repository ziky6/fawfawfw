import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36";

let cachedAuth: { cookie: string; crumb: string; ts: number } | null = null;

async function getYahooAuth(force = false) {
  if (!force && cachedAuth && Date.now() - cachedAuth.ts < 25 * 60 * 1000) {
    return cachedAuth;
  }
  try {
    const r1 = await fetch("https://fc.yahoo.com", {
      headers: { "User-Agent": UA },
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    const cookie = r1.headers.get("set-cookie")?.split(";")[0] || "";
    const r2 = await fetch("https://query2.finance.yahoo.com/v1/test/getcrumb", {
      headers: { "User-Agent": UA, Cookie: cookie },
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    const crumb = r2.ok ? (await r2.text()).trim() : "";
    if (cookie && crumb) {
      cachedAuth = { cookie, crumb, ts: Date.now() };
      return cachedAuth;
    }
  } catch {}
  return null;
}

async function fetchSummary(sym: string, forceAuth = false) {
  const auth = await getYahooAuth(forceAuth);
  if (!auth) return null;
  const url = `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(sym)}?modules=financialData&crumb=${encodeURIComponent(auth.crumb)}`;
  const r = await fetch(url, {
    headers: { "User-Agent": UA, Cookie: auth.cookie },
    cache: "no-store",
    signal: AbortSignal.timeout(4500),
  });
  if (r.status === 401 && !forceAuth) return fetchSummary(sym, true);
  if (!r.ok) return null;
  const j = await r.json();
  return j?.quoteSummary?.result?.[0]?.financialData ?? null;
}

export async function GET(req: NextRequest) {
  const ticker = (new URL(req.url).searchParams.get("ticker") || "").trim().toUpperCase();
  if (!ticker) return NextResponse.json({ error: "ticker required" }, { status: 400 });

  const fd = await fetchSummary(ticker).catch(() => null);
  const num = (x: any): number | null => (typeof x?.raw === "number" && Number.isFinite(x.raw) ? x.raw : null);

  return NextResponse.json(
    {
      ticker,
      targetMean: num(fd?.targetMeanPrice),
      targetLow: num(fd?.targetLowPrice),
      targetHigh: num(fd?.targetHighPrice),
      analystCount: num(fd?.numberOfAnalystOpinions),
      recommendationKey: typeof fd?.recommendationKey === "string" ? fd.recommendationKey : null,
      revenueGrowth: num(fd?.revenueGrowth),
      profitMargins: num(fd?.profitMargins),
      returnOnEquity: num(fd?.returnOnEquity),
      updatedAt: Date.now(),
    },
    { headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}
