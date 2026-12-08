import { NextRequest, NextResponse } from "next/server";
import { toCnbcSymbol } from "@/lib/liveQuote";

export const dynamic = "force-dynamic";

export interface ChartPoint {
  t: number; // epoch ms
  timeLabel: string;
  open: number;
  high: number;
  low: number;
  close: number;
}

const CHART_CACHE = new Map<string, { points: ChartPoint[]; expiresAt: number }>();
const CACHE_TTL_MS = 30_000;

function formatBarTime(ms: number, range: string): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");

  if (range === "1D") return `${m}-${day} ${hh}:${mm}`;
  if (range === "1W") return `${m}-${day} ${hh}:${mm}`;
  if (range === "10Y") return `${y}-${m}-${day}`;
  return `${y}-${m}-${day}`;
}

function downsampleOHLC(bars: ChartPoint[], maxBars: number): ChartPoint[] {
  if (bars.length <= maxBars) return bars;
  const bucketSize = bars.length / maxBars;
  const out: ChartPoint[] = [];
  for (let i = 0; i < maxBars; i++) {
    const start = Math.floor(i * bucketSize);
    const end = Math.min(bars.length, Math.floor((i + 1) * bucketSize));
    if (start >= end) continue;
    const slice = bars.slice(start, end);
    const open = slice[0].open;
    const close = slice[slice.length - 1].close;
    let high = slice[0].high;
    let low = slice[0].low;
    for (const b of slice) {
      if (b.high > high) high = b.high;
      if (b.low < low) low = b.low;
    }
    const last = slice[slice.length - 1];
    out.push({
      t: last.t,
      timeLabel: last.timeLabel,
      open: Math.round(open * 100) / 100,
      high: Math.round(high * 100) / 100,
      low: Math.round(low * 100) / 100,
      close: Math.round(close * 100) / 100,
    });
  }
  return out;
}

export async function GET(req: NextRequest) {
  const symbol = (req.nextUrl.searchParams.get("symbol") || "").trim().toUpperCase();
  const range = (req.nextUrl.searchParams.get("range") || "1M").trim().toUpperCase();

  if (!symbol) {
    return NextResponse.json({ points: [] });
  }

  const cacheKey = `${symbol}:${range}`;
  const cached = CHART_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({ symbol, range, points: cached.points });
  }

  const cnbcMap: Record<string, string> = {
    "1D": "1D",
    "1W": "5D",
    "1M": "1M",
    "1Y": "1Y",
    "10Y": "ALL",
  };
  const cnbcTf = cnbcMap[range] || "1M";

  try {
    const cnbcSym = toCnbcSymbol(symbol);
    const url = `https://ts-api.cnbc.com/harmony/app/charts/${cnbcTf}.json?symbol=${encodeURIComponent(
      cnbcSym
    )}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      return NextResponse.json({ symbol, range, points: [] });
    }

    const json: any = await res.json();
    const rawBars: any[] = json?.barData?.priceBars || [];
    const now = Date.now();
    const cutoffMs =
      range === "10Y"
        ? now - 10 * 365.25 * 24 * 3600 * 1000
        : range === "1Y"
        ? now - 366 * 24 * 3600 * 1000
        : range === "1M"
        ? now - 33 * 24 * 3600 * 1000
        : 0;

    let parsed: ChartPoint[] = [];
    for (const b of rawBars) {
      const t = Number(b.tradeTimeinMills);
      const open = parseFloat(b.open);
      const high = parseFloat(b.high);
      const low = parseFloat(b.low);
      const close = parseFloat(b.close);
      if (!Number.isFinite(t) || !Number.isFinite(close) || close <= 0) continue;
      if (cutoffMs > 0 && t < cutoffMs) continue;
      parsed.push({
        t,
        timeLabel: formatBarTime(t, range),
        open: Number.isFinite(open) && open > 0 ? Math.round(open * 100) / 100 : Math.round(close * 100) / 100,
        high: Number.isFinite(high) && high > 0 ? Math.round(high * 100) / 100 : Math.round(close * 100) / 100,
        low: Number.isFinite(low) && low > 0 ? Math.round(low * 100) / 100 : Math.round(close * 100) / 100,
        close: Math.round(close * 100) / 100,
      });
    }

    // If cutoff filtered everything (e.g. weekend or newly listed), fall back to all returned bars
    if (parsed.length === 0 && rawBars.length > 0) {
      for (const b of rawBars) {
        const t = Number(b.tradeTimeinMills);
        const close = parseFloat(b.close);
        if (!Number.isFinite(t) || !Number.isFinite(close) || close <= 0) continue;
        const open = parseFloat(b.open);
        const high = parseFloat(b.high);
        const low = parseFloat(b.low);
        parsed.push({
          t,
          timeLabel: formatBarTime(t, range),
          open: Number.isFinite(open) && open > 0 ? Math.round(open * 100) / 100 : Math.round(close * 100) / 100,
          high: Number.isFinite(high) && high > 0 ? Math.round(high * 100) / 100 : Math.round(close * 100) / 100,
          low: Number.isFinite(low) && low > 0 ? Math.round(low * 100) / 100 : Math.round(close * 100) / 100,
          close: Math.round(close * 100) / 100,
        });
      }
    }

    parsed.sort((a, b) => a.t - b.t);
    const points = downsampleOHLC(parsed, 72);

    CHART_CACHE.set(cacheKey, { points, expiresAt: Date.now() + CACHE_TTL_MS });
    return NextResponse.json({ symbol, range, points });
  } catch {
    return NextResponse.json({ symbol, range, points: [] });
  }
}
