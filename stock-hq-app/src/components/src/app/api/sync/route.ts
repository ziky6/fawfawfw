import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const NO_CACHE = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
  "CDN-Cache-Control": "no-store",
  "Netlify-CDN-Cache-Control": "no-store",
};

function getUpstash() {
  const url = (process.env.UPSTASH_REDIS_REST_URL || "").replace(/\/+$/, "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || "";
  if (!url || !token) return null;
  return { url, token };
}

function sanitizeKey(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 48);
  return cleaned ? `stockhq:sync:v1:${cleaned}` : "";
}

export async function GET(req: NextRequest) {
  const cfg = getUpstash();
  if (!cfg) {
    return NextResponse.json({ configured: false, data: null }, { headers: NO_CACHE });
  }
  const key = sanitizeKey(new URL(req.url).searchParams.get("key") || "");
  if (!key) {
    return NextResponse.json({ configured: true, error: "invalid key" }, { status: 400, headers: NO_CACHE });
  }
  try {
    const r = await fetch(`${cfg.url}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${cfg.token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) {
      return NextResponse.json({ configured: true, data: null }, { headers: NO_CACHE });
    }
    const j = await r.json();
    const parsed = typeof j?.result === "string" ? JSON.parse(j.result) : null;
    return NextResponse.json({ configured: true, data: parsed }, { headers: NO_CACHE });
  } catch {
    return NextResponse.json({ configured: true, data: null }, { headers: NO_CACHE });
  }
}

export async function POST(req: NextRequest) {
  const cfg = getUpstash();
  if (!cfg) {
    return NextResponse.json({ configured: false, ok: false }, { headers: NO_CACHE });
  }
  try {
    const body = await req.json();
    const key = sanitizeKey(String(body?.key || ""));
    if (!key || !body?.data) {
      return NextResponse.json({ configured: true, ok: false, error: "invalid payload" }, { status: 400, headers: NO_CACHE });
    }
    const payloadStr = JSON.stringify({ ...body.data, updatedAt: Date.now() });
    if (payloadStr.length > 200_000) {
      return NextResponse.json({ configured: true, ok: false, error: "payload too large" }, { status: 413, headers: NO_CACHE });
    }
    const r = await fetch(`${cfg.url}/set/${encodeURIComponent(key)}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "text/plain",
      },
      body: payloadStr,
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    return NextResponse.json(
      { configured: true, ok: r.ok, savedAt: Date.now() },
      { headers: NO_CACHE }
    );
  } catch {
    return NextResponse.json({ configured: true, ok: false }, { status: 500, headers: NO_CACHE });
  }
}
