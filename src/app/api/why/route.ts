import { NextRequest, NextResponse } from "next/server";
import { evaluateNewsCredibility, formatRelativeTime } from "@/lib/newsCredibility";
import { translateHeadlinesToZh } from "@/lib/newsIntel";

export const dynamic = "force-dynamic";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36";
const BULL = /\b(rise|rises|rally|surge|surges|jump|jumps|beat|beats|upgrade|upgrades|soar|soars|record|boost|rebound|gain|gains|deal|partnership|raises|strong)\b|大涨|上涨|拉升|上调|超预期|利好|合作|新高|增持|看好|走强/i;
const BEAR = /\b(drop|drops|fall|falls|plunge|slump|downgrade|miss|misses|probe|lawsuit|tariff|ban|risk|fear|crash|tumble|decline|cut|cuts|warning|selloff|weak)\b|大跌|暴跌|下跌|下挫|下调|审查|预警|抛售|利空|风险|承压|担忧/i;

function tag(s: string, t: string) {
  const m = s.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`));
  return (m?.[1] || "").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
}

async function news(q: string, cn: boolean) {
  const loc = cn ? "hl=zh-CN&gl=CN&ceid=CN:zh-Hans" : "hl=en-US&gl=US&ceid=US:en";
  try {
    const r = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(q + " when:1d")}&${loc}`, {
      headers: { "User-Agent": UA }, cache: "no-store", signal: AbortSignal.timeout(4500),
    });
    if (!r.ok) return [];
    const xml = await r.text();
    const out: { title: string; link: string; source: string; ts: number }[] = [];
    for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const b = m[1];
      const source = tag(b, "source");
      let title = tag(b, "title");
      if (source && title.endsWith(" - " + source)) title = title.slice(0, -(source.length + 3));
      if (/\b(call|put) option|options? (chain|expir)/i.test(title)) continue;
      out.push({ title, link: tag(b, "link"), source, ts: Date.parse(tag(b, "pubDate")) || 0 });
    }
    return out.sort((a, b) => b.ts - a.ts).slice(0, 6);
  } catch { return []; }
}

async function chg(sym: string): Promise<number | null> {
  try {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=5d&interval=1d`, {
      headers: { "User-Agent": UA }, cache: "no-store", signal: AbortSignal.timeout(4000),
    });
    const j = await r.json();
    const m = j?.chart?.result?.[0]?.meta;
    if (m?.regularMarketPrice && m?.chartPreviousClose) return ((m.regularMarketPrice - m.chartPreviousClose) / m.chartPreviousClose) * 100;
  } catch {}
  return null;
}

export async function GET(req: NextRequest) {
  const sp = new URL(req.url).searchParams;
  const ticker = (sp.get("ticker") || "").toUpperCase();
  const name = sp.get("name") || ticker;
  const dayChg = parseFloat(sp.get("dayChg") || "0");
  const price = parseFloat(sp.get("price") || "0");
  const ma50 = parseFloat(sp.get("ma50") || "0");
  const ma200 = parseFloat(sp.get("ma200") || "0");
  const cn = sp.get("region") === "CN";
  if (!ticker) return NextResponse.json({ error: "ticker required" }, { status: 400 });

  const base = ticker.replace(".TO", "");
  const [items, bench] = await Promise.all([
    news(`${base} ${name} stock`, false),
    chg(ticker.endsWith(".TO") ? "^GSPTSE" : "SPY"),
  ]);
  const zh = await translateHeadlinesToZh(items.map((i) => i.title)).catch(() => items.map((i) => i.title));
  const headlines = items.map((i, k) => {
    const cred = evaluateNewsCredibility(i.title, i.source, "major");
    const bull = BULL.test(i.title), bear = BEAR.test(i.title);
    return {
      title: i.title, zh: zh[k] || i.title, link: i.link, source: i.source,
      ago: formatRelativeTime(i.ts), ts: i.ts,
      credibility: cred.credibility, credibilityLabel: cred.credibilityLabel,
      tone: bull && !bear ? "利好" : bear && !bull ? "利空" : "中性",
    };
  });

  const up = dayChg >= 0;
  const abs = Math.abs(dayChg).toFixed(2);
  const parts: string[] = [];
  let driver = "";
  if (bench !== null) {
    const bn = ticker.endsWith(".TO") ? "TSX 大盘" : "标普500";
    const diff = dayChg - bench;
    if (Math.abs(dayChg) < 0.3) driver = "今日基本横盘，没有明显驱动";
    else if (Math.sign(dayChg) === Math.sign(bench) && Math.abs(diff) < Math.max(0.6, Math.abs(bench) * 0.5))
      driver = `主要是大盘带动：${bn}今日 ${bench >= 0 ? "+" : ""}${bench.toFixed(2)}%，该股基本同步`;
    else if (Math.sign(dayChg) === Math.sign(bench))
      driver = `大盘${bench >= 0 ? "上涨" : "下跌"} ${Math.abs(bench).toFixed(2)}%，但该股${up ? "涨得更多" : "跌得更多"}（相对大盘 ${diff >= 0 ? "+" : ""}${diff.toFixed(2)}%），有个股自身因素`;
    else driver = `逆大盘走势：${bn} ${bench >= 0 ? "+" : ""}${bench.toFixed(2)}%，该股独立${up ? "上涨" : "下跌"}，主要是个股消息/资金面`;
    parts.push(driver);
  }
  const top = headlines.find((h) => h.tone === (up ? "利好" : "利空")) || headlines[0];
  if (top) parts.push(`最新相关消息（${top.source || "媒体"}，${top.ago}）：${top.zh}`);
  else parts.push("过去 24 小时未发现该股专属新闻，多半是跟随大盘/板块或技术面波动");
  if (price && ma50) parts.push(price >= ma50 ? `价格在 50 日均线上方，趋势偏强${ma200 && price < ma200 ? "（但仍低于 200 日线）" : ""}` : "价格在 50 日均线下方，短期趋势偏弱");

  return NextResponse.json({
    headline: `${ticker} 今日${up ? "上涨" : "下跌"} ${abs}%`,
    up, bench, parts, headlines, updatedAt: Date.now(),
  }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
