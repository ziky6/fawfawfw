"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { computeSentiment, evaluateAnchors, EvaluationResult, LiveStockData } from "@/lib/anchors";
import { DEFAULT_HOLDINGS, Holding } from "@/lib/defaults";
import { GURUS, GuruMove } from "@/lib/gurus";

type TabKey = "home" | "mine" | "recommend" | "gurus" | "search";

interface MarketNews {
  title: string;
  publisher?: string;
  link?: string;
  tickers: string[];
  time?: string;
  credibility?: "credible" | "caution" | "unreliable";
  credibilityLabel?: string;
  credibilityReason?: string;
}

interface DailyAdvice {
  tag: string;
  headline: string;
  avgTech: number;
  avgDef: number;
}

const HOLDINGS_KEY = "ws_hq_holdings_v1";

function fmtMoney(v: number) {
  return (
    "$" +
    Number(v).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

function fmtPct(v: number) {
  const n = Number(v);
  return `${n > 0 ? "+" : ""}${n.toFixed(2)}%`;
}

function verdictBadgeStyle(verdict: EvaluationResult["verdict"]): React.CSSProperties {
  if (verdict === "strong_buy") {
    return { backgroundColor: "var(--green)", color: "var(--bg)" };
  }
  if (verdict === "buy") {
    return { backgroundColor: "color-mix(in srgb, var(--green) 16%, transparent)", color: "var(--green)" };
  }
  return { backgroundColor: "color-mix(in srgb, var(--amber) 16%, transparent)", color: "var(--amber)" };
}

function sentimentBadgeStyle(tone: "bull" | "bear" | "neutral"): React.CSSProperties {
  if (tone === "bull") {
    return { backgroundColor: "color-mix(in srgb, var(--green) 14%, transparent)", color: "var(--green)" };
  }
  if (tone === "bear") {
    return { backgroundColor: "color-mix(in srgb, var(--red) 14%, transparent)", color: "var(--red)" };
  }
  return { backgroundColor: "color-mix(in srgb, var(--fg) 8%, transparent)", color: "var(--muted)" };
}

function guruActionStyle(action: GuruMove["action"]): React.CSSProperties {
  if (action === "新进" || action === "加仓") {
    return { backgroundColor: "color-mix(in srgb, var(--green) 16%, transparent)", color: "var(--green)" };
  }
  if (action === "清仓" || action === "做空") {
    return { backgroundColor: "color-mix(in srgb, var(--red) 16%, transparent)", color: "var(--red)" };
  }
  if (action === "减持") {
    return { backgroundColor: "color-mix(in srgb, var(--amber) 16%, transparent)", color: "var(--amber)" };
  }
  return { backgroundColor: "color-mix(in srgb, var(--fg) 8%, transparent)", color: "var(--muted)" };
}

function credibilityBadgeStyle(level?: "credible" | "caution" | "unreliable"): React.CSSProperties {
  if (level === "unreliable") {
    return { backgroundColor: "color-mix(in srgb, var(--red) 16%, transparent)", color: "var(--red)" };
  }
  if (level === "caution") {
    return { backgroundColor: "color-mix(in srgb, var(--amber) 18%, transparent)", color: "var(--amber)" };
  }
  return { backgroundColor: "color-mix(in srgb, var(--green) 14%, transparent)", color: "var(--green)" };
}

export default function StockHQPage() {
  const [tab, setTab] = useState<TabKey>("recommend");
  const [prevTab, setPrevTab] = useState<TabKey>("recommend");
  const [homeSector, setHomeSector] = useState<"tech" | "defensive">("tech");
  const [newsFilter, setNewsFilter] = useState<"all" | "credible">("all");
  const [selectedGuruId, setSelectedGuruId] = useState<string>("ackman");

  const [holdings, setHoldings] = useState<Holding[]>(DEFAULT_HOLDINGS);
  const [marketStocks, setMarketStocks] = useState<LiveStockData[]>([]);
  const [myQuotes, setMyQuotes] = useState<Record<string, LiveStockData>>({});
  const [news, setNews] = useState<MarketNews[]>([]);
  const [dailyAdvice, setDailyAdvice] = useState<DailyAdvice>({
    tag: "加载中",
    headline: "正在拉取实时行情并计算三锚...",
    avgTech: 0,
    avgDef: 0,
  });

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<LiveStockData[]>([]);
  const [searching, setSearching] = useState(false);

  const [detailStock, setDetailStock] = useState<LiveStockData | null>(null);
  const [detailTicker, setDetailTicker] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>("");
  const [usdToCad, setUsdToCad] = useState<number>(1.4254);
  const [loading, setLoading] = useState(true);

  // Add / Reduce Holding Modal state
  const [tradeMode, setTradeMode] = useState<"add" | "reduce" | null>(null);
  const [addTicker, setAddTicker] = useState("");
  const [addFoundName, setAddFoundName] = useState("");
  const [addPrice, setAddPrice] = useState("");
  const [addShares, setAddShares] = useState("1");
  const [addFetching, setAddFetching] = useState(false);

  const [reduceTicker, setReduceTicker] = useState("");
  const [reduceShares, setReduceShares] = useState("1");

  // Auto-lookup live Google Finance quote when typing ticker in Add modal
  useEffect(() => {
    if (tradeMode !== "add") return;
    const tk = addTicker.trim().toUpperCase();
    if (!tk) {
      setAddFoundName("");
      setAddPrice("");
      setAddFetching(false);
      return;
    }
    const cached = myQuotes[tk] || marketStocks.find((s) => s.ticker === tk);
    if (cached) {
      setAddFoundName(cached.name);
      setAddPrice(cached.price.toFixed(2));
    }
    setAddFetching(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/quote?symbol=${encodeURIComponent(tk)}`, { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          const st: LiveStockData | undefined = data.stocks?.[0];
          if (st) {
            setAddFoundName(st.name);
            setAddPrice(st.price.toFixed(2));
            setMyQuotes((prev) => ({ ...prev, [st.ticker]: st }));
          }
        }
      } finally {
        setAddFetching(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [addTicker, tradeMode, marketStocks, myQuotes]);

  const confirmAddHolding = () => {
    const tk = addTicker.trim().toUpperCase();
    const price = parseFloat(addPrice);
    const shares = parseFloat(addShares);
    if (!tk || !Number.isFinite(price) || price <= 0 || !Number.isFinite(shares) || shares <= 0) return;

    setHoldings((prev) => {
      const idx = prev.findIndex((h) => h.ticker === tk);
      let next: Holding[];
      if (idx >= 0) {
        const cur = prev[idx];
        const newShares = Math.round((cur.shares + shares) * 1000) / 1000;
        const newAvg = Math.round(((cur.shares * cur.avgCost + shares * price) / newShares) * 100) / 100;
        next = prev.map((h, i) => (i === idx ? { ...h, shares: newShares, avgCost: newAvg } : h));
      } else {
        const q = myQuotes[tk];
        const sellTarget = Math.round(Math.max((q?.high52 ?? price) * 0.95, price * 1.25) * 100) / 100;
        next = [{ ticker: tk, shares, avgCost: price, targetShares: Math.ceil(shares) + 2, sellTarget }, ...prev];
      }
      try { localStorage.setItem(HOLDINGS_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
    setTradeMode(null);
  };

  const confirmReduceHolding = () => {
    const tk = reduceTicker;
    const sh = parseFloat(reduceShares);
    if (!tk || !Number.isFinite(sh) || sh <= 0) return;
    setHoldings((prev) => {
      const next = prev
        .map((h) => {
          if (h.ticker !== tk) return h;
          const remain = Math.round((h.shares - sh) * 1000) / 1000;
          return remain <= 0.0001 ? null : { ...h, shares: remain };
        })
        .filter((x): x is Holding => x !== null);
      try { localStorage.setItem(HOLDINGS_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
    setTradeMode(null);
  };

  // Load saved holdings from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(HOLDINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) setHoldings(parsed);
      }
    } catch {}
  }, []);

  const fetchMarket = useCallback(async () => {
    try {
      const hParam = holdings.map((h) => h.ticker).join(",");
      const res = await fetch(`/api/market?holdings=${encodeURIComponent(hParam)}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.stocks)) {
        setMarketStocks(data.stocks);
        setMyQuotes((prev) => {
          const next = { ...prev };
          for (const s of data.stocks as LiveStockData[]) next[s.ticker] = s;
          return next;
        });
      }
      if (Array.isArray(data.news)) setNews(data.news);
      if (data.dailyAdvice) setDailyAdvice(data.dailyAdvice);
      if (typeof data.usdToCad === "number" && data.usdToCad > 0) setUsdToCad(data.usdToCad);
      setLastUpdated(new Date().toLocaleTimeString("zh-CN", { hour12: false }));
    } finally {
      setLoading(false);
    }
  }, [holdings]);

  const fetchHoldingsQuotes = useCallback(async () => {
    const syms = holdings.map((h) => h.ticker).join(",");
    if (!syms) return;
    try {
      const res = await fetch(`/api/quote?symbols=${encodeURIComponent(syms)}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.stocks)) {
        setMyQuotes((prev) => {
          const next = { ...prev };
          for (const s of data.stocks as LiveStockData[]) next[s.ticker] = s;
          return next;
        });
        setLastUpdated(new Date().toLocaleTimeString("zh-CN", { hour12: false }));
      }
    } catch {}
  }, [holdings]);

  // Initial load + 10-second live refresh (like Wealthsimple!)
  useEffect(() => {
    fetchMarket();
    fetchHoldingsQuotes();
    const timer = setInterval(() => {
      fetchHoldingsQuotes();
      fetchMarket();
    }, 10000);
    return () => clearInterval(timer);
  }, [fetchMarket, fetchHoldingsQuotes]);

  // Debounced live search across ALL US stocks/ETFs
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.stocks || []);
        }
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // Auto-fetch live quotes for currently viewed Guru's holdings
  useEffect(() => {
    if (tab !== "gurus") return;
    const g = GURUS.find((x) => x.id === selectedGuruId) || GURUS[0];
    const missing = g.moves.map((m) => m.ticker).filter((tk) => !myQuotes[tk]);
    if (missing.length === 0) return;
    fetch(`/api/quote?symbols=${encodeURIComponent(missing.join(","))}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.stocks)) {
          setMyQuotes((prev) => {
            const next = { ...prev };
            for (const s of data.stocks as LiveStockData[]) next[s.ticker] = s;
            return next;
          });
        }
      })
      .catch(() => {});
  }, [tab, selectedGuruId, myQuotes]);

  const openDetail = async (tickerOrStock: string | LiveStockData) => {
    const tk = typeof tickerOrStock === "string" ? tickerOrStock.toUpperCase() : tickerOrStock.ticker;
    setPrevTab(tab);
    setDetailTicker(tk);
    setDetailError(null);
    const existing =
      typeof tickerOrStock === "object"
        ? tickerOrStock
        : myQuotes[tk] || marketStocks.find((s) => s.ticker === tk) || null;
    setDetailStock(existing);
    setDetailLoading(!existing);

    // Fetch fresh quote + stock news for Employee B
    try {
      const res = await fetch(`/api/quote?symbol=${encodeURIComponent(tk)}&news=1`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.stocks?.[0]) {
          const fresh: LiveStockData = data.stocks[0];
          setDetailStock(fresh);
          setMyQuotes((prev) => ({ ...prev, [fresh.ticker]: fresh }));
          setDetailLoading(false);
          return;
        }
      }
      if (!existing) {
        setDetailError(`暂时未能拉取 ${tk} 的实时报价，请稍后重试或直接打开 Google Finance。`);
      }
    } catch {
      if (!existing) {
        setDetailError(`网络请求失败，未能获取 ${tk} 实时报价，请点击重试。`);
      }
    } finally {
      setDetailLoading(false);
    }
  };

  const updateSellTarget = (ticker: string, newTarget: number) => {
    if (!Number.isFinite(newTarget) || newTarget <= 0) return;
    setHoldings((prev) => {
      const next = prev.map((h) => (h.ticker === ticker ? { ...h, sellTarget: Math.round(newTarget * 100) / 100 } : h));
      try {
        localStorage.setItem(HOLDINGS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const getHoldingAlert = useCallback(
    (ticker: string) => {
      const h = holdings.find((x) => x.ticker === ticker);
      if (!h) return null;
      const q = myQuotes[ticker];
      const price = q?.price ?? h.avgCost;
      const target = h.sellTarget ?? Math.round(Math.max((q?.high52 ?? price) * 0.95, h.avgCost * 1.25) * 100) / 100;
      if (price >= target) return { type: "sell" as const, target };
      if (q && q.dayChg <= -5.0) return { type: "risk" as const, target };
      return { type: "none" as const, target };
    },
    [holdings, myQuotes]
  );

  // Portfolio totals
  const portfolioStats = useMemo(() => {
    let totalVal = 0;
    let totalCost = 0;
    for (const h of holdings) {
      const q = myQuotes[h.ticker];
      const price = q?.price ?? h.avgCost;
      totalVal += h.shares * price;
      totalCost += h.shares * h.avgCost;
    }
    const pnl = totalVal - totalCost;
    const pnlPct = totalCost > 0 ? (pnl / totalCost) * 100 : 0;
    return { totalVal, pnl, pnlPct };
  }, [holdings, myQuotes]);

  // Home movers
  const homePool = useMemo(
    () => marketStocks.filter((s) => s.category === homeSector),
    [marketStocks, homeSector]
  );
  const gainers = useMemo(() => [...homePool].sort((a, b) => b.dayChg - a.dayChg).slice(0, 4), [homePool]);
  const losers = useMemo(() => [...homePool].sort((a, b) => a.dayChg - b.dayChg).slice(0, 4), [homePool]);

  // Recommend lists
  const recGroups = useMemo(() => {
    const evaluated = marketStocks.map((s) => ({ s, ev: evaluateAnchors(s) }));
    const buys = evaluated
      .filter((x) => x.ev.verdict === "strong_buy" || x.ev.verdict === "buy")
      .sort((a, b) => (a.ev.verdict === "strong_buy" ? -1 : 1) - (b.ev.verdict === "strong_buy" ? -1 : 1));
    const near = evaluated
      .filter((x) => x.ev.verdict === "wait" && !x.ev.dropOver5 && x.ev.gapPctToBuy1 > 0 && x.ev.gapPctToBuy1 <= 5)
      .sort((a, b) => a.ev.gapPctToBuy1 - b.ev.gapPctToBuy1);
    const dropped = evaluated.filter((x) => x.ev.dropOver5).sort((a, b) => a.s.dayChg - b.s.dayChg);
    return { buys, near, dropped };
  }, [marketStocks]);

  const renderStockCard = (s: LiveStockData) => {
    const ev = evaluateAnchors(s);
    const sent = computeSentiment(s);
    return (
      <button
        key={s.ticker}
        type="button"
        onClick={() => openDetail(s)}
        className="w-full text-left rounded-2xl p-4 sm:p-5 space-y-3 transition-opacity hover:opacity-95 cursor-pointer"
        style={{ background: "var(--card)", border: "1px solid var(--border)" }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-semibold">{s.ticker}</span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold" style={verdictBadgeStyle(ev.verdict)}>
                {ev.verdictText}
              </span>
              <span className="px-2 py-0.5 rounded-full text-xs font-medium" style={sentimentBadgeStyle(sent.tone)}>
                {sent.label}
              </span>
              <span
                className="px-2 py-0.5 rounded-full text-xs"
                style={{ background: "color-mix(in srgb, var(--fg) 7%, transparent)", color: "var(--muted)" }}
              >
                {s.horizon}
              </span>
            </div>
            <div className="text-xs truncate mt-0.5" style={{ color: "var(--muted)" }}>
              {s.name}
            </div>
          </div>
          <div className="text-right shrink-0 tabular-nums">
            <div className="text-base font-semibold">{fmtMoney(s.price)}</div>
            <div className="text-xs font-medium" style={{ color: s.dayChg >= 0 ? "var(--green)" : "var(--red)" }}>
              {fmtPct(s.dayChg)}
            </div>
          </div>
        </div>

        <div
          className="grid grid-cols-3 gap-2 pt-2 text-xs tabular-nums"
          style={{ borderTop: "1px solid var(--border)" }}
        >
          <div>
            <div style={{ color: "var(--muted)" }}>买入价</div>
            <div className="font-semibold mt-0.5">{fmtMoney(ev.buy1.price)}</div>
            <div style={{ color: "var(--muted)" }}>{ev.buy1.label}</div>
          </div>
          <div>
            <div style={{ color: "var(--muted)" }}>加仓价 1</div>
            <div className="font-semibold mt-0.5">{ev.add1 ? fmtMoney(ev.add1.price) : "无"}</div>
            <div style={{ color: "var(--muted)" }}>{ev.add1 ? ev.add1.label : "低点下无锚"}</div>
          </div>
          <div>
            <div style={{ color: "var(--muted)" }}>加仓价 2</div>
            <div className="font-semibold mt-0.5">{ev.add2 ? fmtMoney(ev.add2.price) : "无"}</div>
            <div style={{ color: "var(--muted)" }}>{ev.add2 ? ev.add2.label : "—"}</div>
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="min-h-screen pb-20 sm:pb-8">
      {/* Top Bar */}
      <header
        className="sticky top-0 z-30 backdrop-blur"
        style={{ background: "color-mix(in srgb, var(--bg) 92%, transparent)", borderBottom: "1px solid var(--border)" }}
      >
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center font-semibold text-sm"
              style={{ background: "var(--fg)", color: "var(--bg)" }}
            >
              W
            </div>
            <div>
              <div className="text-base font-semibold tracking-tight leading-none">炒股总部</div>
              <div className="text-[11px] flex items-center gap-1.5 mt-0.5" style={{ color: "var(--muted)" }}>
                <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ background: "var(--green)" }} />
                <span className="tabular-nums">{lastUpdated ? `实时 ${lastUpdated}` : "连接行情中"}</span>
              </div>
            </div>
          </div>

          <nav
            className="hidden sm:flex items-center gap-1 p-1 rounded-full text-xs"
            style={{ background: "var(--card)", border: "1px solid var(--border)" }}
          >
            {(
              [
                ["home", "首页"],
                ["mine", "我的股票"],
                ["recommend", "推荐"],
                ["gurus", "名人"],
                ["search", "搜索"],
              ] as [TabKey, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setDetailStock(null);
                  setDetailTicker(null);
                  setDetailError(null);
                  setTab(key);
                }}
                className="px-3.5 py-1.5 rounded-full font-medium cursor-pointer transition-colors"
                style={
                  tab === key && !detailTicker
                    ? { background: "var(--fg)", color: "var(--bg)" }
                    : { color: "var(--muted)" }
                }
              >
                {label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => {
              fetchMarket();
              fetchHoldingsQuotes();
            }}
            className="text-xs px-3 py-1.5 rounded-full font-medium cursor-pointer"
            style={{ background: "var(--card)", border: "1px solid var(--border)" }}
          >
            刷新
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* DETAIL VIEW */}
        {detailTicker && !detailStock ? (
          <section className="space-y-5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setDetailStock(null);
                  setDetailTicker(null);
                  setDetailError(null);
                  setTab(prevTab);
                }}
                className="text-xs font-medium cursor-pointer"
                style={{ color: "var(--muted)" }}
              >
                ← 返回
              </button>
              <a
                href={`https://www.google.com/finance/quote/${encodeURIComponent(detailTicker)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-medium underline"
                style={{ color: "var(--muted)" }}
              >
                Google Finance 实时盘口 ↗
              </a>
            </div>
            <div
              className="rounded-2xl p-6 space-y-3"
              style={{ background: "var(--card)", border: "1px solid var(--border)" }}
            >
              <div className="text-xl font-semibold">{detailTicker}</div>
              {detailLoading ? (
                <div className="text-sm" style={{ color: "var(--muted)" }}>
                  正在从 Google Finance 与行情源拉取 {detailTicker} 实时报价与三锚...
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="text-sm" style={{ color: "var(--red)" }}>
                    {detailError || `未能加载 ${detailTicker} 报价`}
                  </div>
                  <button
                    type="button"
                    onClick={() => openDetail(detailTicker)}
                    className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
                    style={{ background: "var(--fg)", color: "var(--bg)" }}
                  >
                    重新加载
                  </button>
                </div>
              )}
            </div>
          </section>
        ) : detailStock ? (
          (() => {
            const ev = evaluateAnchors(detailStock);
            const sent = computeSentiment(detailStock);
            const h = holdings.find((x) => x.ticker === detailStock.ticker);
            return (
              <section className="space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDetailStock(null);
                      setDetailTicker(null);
                      setDetailError(null);
                      setTab(prevTab);
                    }}
                    className="text-xs font-medium cursor-pointer"
                    style={{ color: "var(--muted)" }}
                  >
                    ← 返回
                  </button>
                  <a
                    href={
                      detailStock.googleFinanceUrl ||
                      `https://www.google.com/finance/quote/${encodeURIComponent(detailStock.ticker)}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-medium px-3 py-1 rounded-full"
                    style={{ background: "var(--card)", border: "1px solid var(--border)", color: "var(--fg)" }}
                  >
                    Google Finance 实时盘口 ↗
                  </a>
                </div>

                <div
                  className="rounded-2xl p-5 sm:p-7 space-y-6"
                  style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold" style={{ color: "var(--muted)" }}>
                          {detailStock.ticker}
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-full text-xs"
                          style={{ background: "color-mix(in srgb, var(--fg) 7%, transparent)", color: "var(--muted)" }}
                        >
                          {detailStock.horizon}
                        </span>
                      </div>
                      <h2 className="text-xl sm:text-2xl font-semibold tracking-tight">{detailStock.name}</h2>
                      <div className="flex items-baseline gap-3 pt-1 tabular-nums">
                        <span className="text-3xl sm:text-4xl font-semibold">{fmtMoney(detailStock.price)}</span>
                        <span
                          className="text-sm font-medium"
                          style={{ color: detailStock.dayChg >= 0 ? "var(--green)" : "var(--red)" }}
                        >
                          {fmtPct(detailStock.dayChg)} 今日
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col items-start sm:items-end gap-1.5">
                      <span className="text-xs" style={{ color: "var(--muted)" }}>
                        适合买吗（员工 D） · 趋势
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="px-4 py-2 rounded-full text-base font-semibold" style={verdictBadgeStyle(ev.verdict)}>
                          {ev.verdictText}
                        </span>
                        <span className="px-4 py-2 rounded-full text-base font-semibold" style={sentimentBadgeStyle(sent.tone)}>
                          {sent.label}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 买入价 / 加仓价 1 / 加仓价 2 / 长短期 */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                    <div
                      className="rounded-xl p-3.5 space-y-1"
                      style={{
                        background: "color-mix(in srgb, var(--fg) 3%, transparent)",
                        outline: ev.hitBuy1 && !ev.hitAdd1 ? "1.5px solid var(--green)" : "none",
                      }}
                    >
                      <div style={{ color: "var(--muted)" }}>买入价</div>
                      <div className="text-base font-semibold">{fmtMoney(ev.buy1.price)}</div>
                      <div style={{ color: "var(--muted)" }}>{ev.buy1.label}</div>
                    </div>
                    <div
                      className="rounded-xl p-3.5 space-y-1"
                      style={{
                        background: "color-mix(in srgb, var(--fg) 3%, transparent)",
                        outline: ev.hitAdd1 && !ev.hitAdd2 ? "1.5px solid var(--green)" : "none",
                      }}
                    >
                      <div style={{ color: "var(--muted)" }}>加仓价 1</div>
                      <div className="text-base font-semibold">{ev.add1 ? fmtMoney(ev.add1.price) : "无"}</div>
                      <div style={{ color: "var(--muted)" }}>{ev.add1 ? ev.add1.label : "低点下无锚"}</div>
                    </div>
                    <div
                      className="rounded-xl p-3.5 space-y-1"
                      style={{
                        background: "color-mix(in srgb, var(--fg) 3%, transparent)",
                        outline: ev.hitAdd2 ? "1.5px solid var(--green)" : "none",
                      }}
                    >
                      <div style={{ color: "var(--muted)" }}>加仓价 2</div>
                      <div className="text-base font-semibold">{ev.add2 ? fmtMoney(ev.add2.price) : "无"}</div>
                      <div style={{ color: "var(--muted)" }}>{ev.add2 ? ev.add2.label : "—"}</div>
                    </div>
                    <div
                      className="rounded-xl p-3.5 space-y-1"
                      style={{ background: "color-mix(in srgb, var(--fg) 3%, transparent)" }}
                    >
                      <div style={{ color: "var(--muted)" }}>适合长期还是短期</div>
                      <div className="text-base font-semibold">{detailStock.horizon}</div>
                      <div style={{ color: "var(--muted)" }}>{detailStock.horizonNote}</div>
                    </div>
                  </div>

                  {h && (
                    <div
                      className="p-3.5 rounded-xl space-y-2.5 text-xs tabular-nums"
                      style={{ border: "1px solid var(--border)" }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          我的持仓：{h.shares} 股 · 市值 {fmtMoney(h.shares * detailStock.price)} · 均价 {fmtMoney(h.avgCost)}
                        </span>
                        <span
                          className="font-semibold"
                          style={{ color: detailStock.price >= h.avgCost ? "var(--green)" : "var(--red)" }}
                        >
                          {fmtPct(((detailStock.price - h.avgCost) / h.avgCost) * 100)}
                        </span>
                      </div>
                      <div
                        className="flex flex-wrap items-center justify-between gap-2 pt-2"
                        style={{ borderTop: "1px solid var(--border)" }}
                      >
                        <span style={{ color: "var(--muted)" }}>卖出提醒价（到价亮红感叹号 !）</span>
                        <div className="flex items-center gap-1.5">
                          <span style={{ color: "var(--muted)" }}>$</span>
                          <input
                            type="number"
                            step="0.01"
                            defaultValue={(getHoldingAlert(h.ticker)?.target ?? h.avgCost * 1.25).toFixed(2)}
                            onBlur={(e) => updateSellTarget(h.ticker, parseFloat(e.target.value))}
                            className="w-24 px-2 py-1 rounded-lg text-xs font-semibold tabular-nums focus:outline-none"
                            style={{ background: "var(--bg)", border: "1px solid var(--border)" }}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Earnings Tracker: 下次财报日期 + 过去 4 次财报是否达标 */}
                  {detailStock.category !== "etf" && (
                    <div
                      className="rounded-xl p-4 space-y-3 text-xs"
                      style={{ background: "color-mix(in srgb, var(--fg) 3%, transparent)" }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-semibold">
                          下次财报：{detailStock.nextEarningsDate || "待公布"}
                          {detailStock.preEarnings && (
                            <span className="ml-2 px-2 py-0.5 rounded-full" style={verdictBadgeStyle("wait")}>
                              财报前仅买第 1 档
                            </span>
                          )}
                        </div>
                        {detailStock.earningsHistory && detailStock.earningsHistory.length > 0 && (
                          <span
                            className="px-2 py-0.5 rounded-full font-medium"
                            style={
                              detailStock.earningsHistory[detailStock.earningsHistory.length - 1].beat
                                ? sentimentBadgeStyle("bull")
                                : sentimentBadgeStyle("bear")
                            }
                          >
                            最近一次：
                            {detailStock.earningsHistory[detailStock.earningsHistory.length - 1].beat
                              ? "达标 ✓"
                              : "未达标 ✗"}
                          </span>
                        )}
                      </div>

                      {detailStock.earningsHistory && detailStock.earningsHistory.length > 0 ? (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
                          {detailStock.earningsHistory.map((q, idx) => (
                            <div
                              key={idx}
                              className="rounded-lg p-2.5 space-y-0.5"
                              style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                            >
                              <div className="flex items-center justify-between">
                                <span style={{ color: "var(--muted)" }}>{q.quarter}</span>
                                <span
                                  className="font-semibold"
                                  style={{ color: q.beat ? "var(--green)" : "var(--red)" }}
                                >
                                  {q.beat ? "达标 ✓" : "未达标 ✗"}
                                </span>
                              </div>
                              <div style={{ color: "var(--muted)" }}>
                                实际 {q.actual ?? "—"} / 预期 {q.estimate ?? "—"}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div style={{ color: "var(--muted)" }}>正在加载过去 4 次财报记录...</div>
                      )}
                    </div>
                  )}

                  <div className="space-y-3 pt-3" style={{ borderTop: "1px solid var(--border)" }}>
                    <p className="text-sm leading-relaxed">员工 D：{ev.summary}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="rounded-xl p-3 space-y-1" style={{ background: "color-mix(in srgb, var(--fg) 3%, transparent)" }}>
                        <div className="font-semibold">员工 A · 价格锚</div>
                        <p style={{ color: "var(--muted)" }}>
                          52周 {fmtMoney(detailStock.low52)}–{fmtMoney(detailStock.high52)}；MA50{" "}
                          {detailStock.ma50 ? fmtMoney(detailStock.ma50) : "—"} / MA200{" "}
                          {detailStock.ma200 ? fmtMoney(detailStock.ma200) : "—"}
                        </p>
                      </div>
                      <div className="rounded-xl p-3 space-y-1.5" style={{ background: "color-mix(in srgb, var(--fg) 3%, transparent)" }}>
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-semibold">员工 B · 最新新闻</span>
                          {detailStock.news?.[0]?.credibilityLabel && (
                            <span
                              className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                              style={credibilityBadgeStyle(detailStock.news[0].credibility)}
                            >
                              {detailStock.news[0].credibilityLabel}
                            </span>
                          )}
                        </div>
                        <p style={{ color: "var(--muted)" }}>
                          {detailStock.news?.[0]?.title || "暂无重大突发新闻"}
                        </p>
                        {detailStock.news?.[0]?.credibilityReason && (
                          <p className="text-[11px] opacity-85" style={{ color: detailStock.news[0].credibility === "unreliable" ? "var(--red)" : "var(--muted)" }}>
                            鉴别：{detailStock.news[0].credibilityReason}
                          </p>
                        )}
                      </div>
                      <div className="rounded-xl p-3 space-y-1" style={{ background: "color-mix(in srgb, var(--fg) 3%, transparent)" }}>
                        <div className="font-semibold">员工 C · 估值</div>
                        <p style={{ color: "var(--muted)" }}>
                          动态 PE {detailStock.forwardPE ? `${detailStock.forwardPE}x` : "—"} · 静态 PE{" "}
                          {detailStock.trailingPE ? `${detailStock.trailingPE}x` : "—"}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            );
          })()
        ) : (
          <>
            {/* TAB 1: 首页 */}
            {tab === "home" && (
              <section className="space-y-6">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold">今日重要新闻与影响股票</h2>
                      <span className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                        每 10 秒同步{lastUpdated ? ` · ${lastUpdated}` : ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setNewsFilter("all")}
                        className="px-2.5 py-1 rounded-full font-medium cursor-pointer"
                        style={
                          newsFilter === "all"
                            ? { background: "var(--fg)", color: "var(--bg)" }
                            : { background: "var(--card)", color: "var(--muted)" }
                        }
                      >
                        全部
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewsFilter("credible")}
                        className="px-2.5 py-1 rounded-full font-medium cursor-pointer"
                        style={
                          newsFilter === "credible"
                            ? { background: "var(--fg)", color: "var(--bg)" }
                            : { background: "var(--card)", color: "var(--muted)" }
                        }
                      >
                        仅看可信
                      </button>
                    </div>
                  </div>
                  <div
                    className="rounded-2xl divide-y overflow-hidden"
                    style={{ background: "var(--card)", border: "1px solid var(--border)", borderColor: "var(--border)" }}
                  >
                    {/* Pinned Red ! Sell Alerts */}
                    {holdings
                      .map((h) => ({ h, q: myQuotes[h.ticker], al: getHoldingAlert(h.ticker) }))
                      .filter((x) => x.al?.type === "sell")
                      .map(({ h, q, al }) => (
                        <div
                          key={`sell-${h.ticker}`}
                          className="p-4 sm:p-5 space-y-2"
                          style={{ background: "color-mix(in srgb, var(--red) 10%, transparent)", borderColor: "var(--border)" }}
                        >
                          <div className="flex items-center gap-2 text-xs">
                            <span
                              className="inline-flex items-center justify-center w-4 h-4 rounded-full text-xs font-bold shrink-0"
                              style={{ background: "var(--red)", color: "#fff" }}
                            >
                              !
                            </span>
                            <span className="px-2 py-0.5 rounded-full font-semibold" style={sentimentBadgeStyle("bear")}>
                              卖出提醒
                            </span>
                          </div>
                          <div className="text-sm font-semibold">
                            {h.ticker} 现价 {fmtMoney(q?.price ?? h.avgCost)} 已达到卖出提醒价 {fmtMoney(al!.target)}
                          </div>
                          <button
                            type="button"
                            onClick={() => openDetail(h.ticker)}
                            className="text-xs px-3 py-1 rounded-full cursor-pointer"
                            style={{ border: "1px solid var(--border)" }}
                          >
                            查看详情 →
                          </button>
                        </div>
                      ))}

                    {(() => {
                      const shownNews =
                        newsFilter === "credible" ? news.filter((n) => n.credibility === "credible") : news;
                      if (shownNews.length === 0) {
                        return (
                          <div className="p-5 text-xs" style={{ color: "var(--muted)" }}>
                            {loading ? "正在加载实时新闻并鉴别真假..." : "暂无符合条件的新闻"}
                          </div>
                        );
                      }
                      return shownNews.map((item, i) => {
                        const hasAlert = item.tickers.some((tk) => {
                          const al = getHoldingAlert(tk);
                          return al && (al.type === "sell" || al.type === "risk");
                        });
                        const isFake = item.credibility === "unreliable";
                        return (
                          <div
                            key={i}
                            className="p-4 sm:p-5 space-y-2"
                            style={{
                              borderColor: "var(--border)",
                              background: isFake ? "color-mix(in srgb, var(--red) 5%, transparent)" : undefined,
                            }}
                          >
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              {hasAlert && (
                                <span
                                  className="inline-flex items-center justify-center w-4 h-4 rounded-full text-xs font-bold shrink-0"
                                  style={{ background: "var(--red)", color: "#fff" }}
                                >
                                  !
                                </span>
                              )}
                              {item.credibilityLabel && (
                                <span
                                  className="px-2 py-0.5 rounded-full font-semibold"
                                  style={credibilityBadgeStyle(item.credibility)}
                                >
                                  {item.credibilityLabel}
                                </span>
                              )}
                              {item.publisher && <span style={{ color: "var(--muted)" }}>{item.publisher}</span>}
                              {item.time && <span style={{ color: "var(--muted)" }}>· {item.time}</span>}
                            </div>
                            <div className="text-sm font-semibold leading-snug">
                              {item.link ? (
                                <a href={item.link} target="_blank" rel="noopener noreferrer" className="hover:underline">
                                  {item.title}
                                </a>
                              ) : (
                                item.title
                              )}
                            </div>
                            {item.credibilityReason && (
                              <div
                                className="text-xs leading-relaxed"
                                style={{ color: isFake ? "var(--red)" : "var(--muted)" }}
                              >
                                员工 B 鉴别：{item.credibilityReason}
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {item.tickers.map((tk) => {
                                const al = getHoldingAlert(tk);
                                const bang = al && (al.type === "sell" || al.type === "risk");
                                return (
                                  <button
                                    key={tk}
                                    type="button"
                                    onClick={() => openDetail(tk)}
                                    className="px-2.5 py-0.5 rounded-full text-xs font-medium cursor-pointer inline-flex items-center gap-1"
                                    style={{ border: "1px solid var(--border)" }}
                                  >
                                    {bang && (
                                      <span
                                        className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-[10px] font-bold"
                                        style={{ background: "var(--red)", color: "#fff" }}
                                      >
                                        !
                                      </span>
                                    )}
                                    <span>{tk}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold">今日涨跌榜</h2>
                    <div className="flex items-center gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setHomeSector("tech")}
                        className="px-3 py-1 rounded-full font-medium cursor-pointer"
                        style={
                          homeSector === "tech"
                            ? { background: "var(--fg)", color: "var(--bg)" }
                            : { background: "var(--card)", color: "var(--muted)" }
                        }
                      >
                        科技股
                      </button>
                      <button
                        type="button"
                        onClick={() => setHomeSector("defensive")}
                        className="px-3 py-1 rounded-full font-medium cursor-pointer"
                        style={
                          homeSector === "defensive"
                            ? { background: "var(--fg)", color: "var(--bg)" }
                            : { background: "var(--card)", color: "var(--muted)" }
                        }
                      >
                        防守股
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[
                      { title: `${homeSector === "tech" ? "科技股" : "防守股"} · 涨多/抗跌`, list: gainers, color: "var(--green)" },
                      { title: `${homeSector === "tech" ? "科技股" : "防守股"} · 跌多/回调`, list: losers, color: "var(--red)" },
                    ].map((col) => (
                      <div
                        key={col.title}
                        className="rounded-2xl overflow-hidden"
                        style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                      >
                        <div className="px-4 py-3 text-xs font-semibold" style={{ borderBottom: "1px solid var(--border)" }}>
                          {col.title}
                        </div>
                        <div className="divide-y" style={{ borderColor: "var(--border)" }}>
                          {col.list.map((s) => {
                            const ev = evaluateAnchors(s);
                            return (
                              <button
                                key={s.ticker}
                                type="button"
                                onClick={() => openDetail(s)}
                                className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 cursor-pointer"
                                style={{ borderColor: "var(--border)" }}
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="text-sm font-semibold">{s.ticker}</span>
                                    <span className="px-2 py-0.5 rounded-full text-xs font-medium" style={verdictBadgeStyle(ev.verdict)}>
                                      {ev.verdictText}
                                    </span>
                                  </div>
                                  <div className="text-xs truncate mt-0.5" style={{ color: "var(--muted)" }}>
                                    {s.name}
                                  </div>
                                </div>
                                <div className="text-right shrink-0 tabular-nums">
                                  <div className="text-sm font-semibold">{fmtMoney(s.price)}</div>
                                  <div className="text-xs font-medium" style={{ color: s.dayChg >= 0 ? "var(--green)" : "var(--red)" }}>
                                    {fmtPct(s.dayChg)}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {/* TAB 2: 我的股票 */}
            {tab === "mine" && (
              <section className="space-y-5">
                <div
                  className="rounded-2xl p-5 sm:p-6 space-y-3"
                  style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                >
                  <div className="flex items-center justify-between text-xs" style={{ color: "var(--muted)" }}>
                    <span>TFSA 美股持仓 · 共 {holdings.length} 只</span>
                    <span>每 10 秒实时更新</span>
                  </div>
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <div className="text-3xl font-semibold tracking-tight tabular-nums">{fmtMoney(portfolioStats.totalVal)}</div>
                        <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>USD</span>
                      </div>
                      <div className="text-sm font-medium tabular-nums" style={{ color: "var(--muted)" }}>
                        ≈ CA{fmtMoney(portfolioStats.totalVal * usdToCad)}
                        <span className="text-xs ml-1.5 opacity-80">（汇率 {usdToCad.toFixed(4)}）</span>
                      </div>
                      <div
                        className="text-sm font-medium tabular-nums"
                        style={{ color: portfolioStats.pnl >= 0 ? "var(--green)" : "var(--red)" }}
                      >
                        {portfolioStats.pnl >= 0 ? "+" : "-"}
                        {fmtMoney(Math.abs(portfolioStats.pnl))} ({fmtPct(portfolioStats.pnlPct)})
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setAddTicker("");
                          setAddFoundName("");
                          setAddPrice("");
                          setAddShares("1");
                          setTradeMode("add");
                        }}
                        className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
                        style={{ background: "var(--fg)", color: "var(--bg)" }}
                      >
                        + 增加
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!holdings.length) return;
                          setReduceTicker(holdings[0].ticker);
                          setReduceShares(String(Math.min(1, holdings[0].shares)));
                          setTradeMode("reduce");
                        }}
                        className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
                        style={{ background: "color-mix(in srgb, var(--fg) 5%, transparent)", border: "1px solid var(--border)" }}
                      >
                        - 减少
                      </button>
                    </div>
                  </div>
                </div>

                {/* Add / Reduce Modal */}
                {tradeMode && (
                  <div
                    className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
                    onClick={() => setTradeMode(null)}
                  >
                    <div
                      className="rounded-2xl w-full max-w-sm p-5 sm:p-6 space-y-4"
                      style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-between">
                        <h3 className="text-base font-semibold">{tradeMode === "add" ? "增加持仓" : "减少持仓"}</h3>
                        <button
                          type="button"
                          onClick={() => setTradeMode(null)}
                          className="text-xs cursor-pointer"
                          style={{ color: "var(--muted)" }}
                        >
                          关闭
                        </button>
                      </div>

                      {tradeMode === "add" ? (
                        <div className="space-y-3.5 text-xs">
                          <label className="block space-y-1.5">
                            <span style={{ color: "var(--muted)" }}>名称（输入股票代码自动查实时股价）</span>
                            <input
                              type="text"
                              value={addTicker}
                              onChange={(e) => setAddTicker(e.target.value.toUpperCase())}
                              placeholder="如 JNJ、VOO、AAPL、GOOG..."
                              className="w-full px-3.5 py-2.5 rounded-xl text-sm uppercase focus:outline-none"
                              style={{ background: "var(--bg)", border: "1px solid var(--border)" }}
                            />
                          </label>

                          <div
                            className="rounded-xl p-3 flex items-center justify-between gap-2 tabular-nums"
                            style={{ background: "color-mix(in srgb, var(--fg) 3%, transparent)" }}
                          >
                            <div className="min-w-0">
                              <div className="font-semibold truncate">
                                {addFetching ? "正在查实时股价..." : addFoundName || "输入代码自动查价"}
                              </div>
                              <div style={{ color: "var(--muted)" }}>Google Finance 实时价（可修改）</div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <span style={{ color: "var(--muted)" }}>$</span>
                              <input
                                type="number"
                                step="0.01"
                                value={addPrice}
                                onChange={(e) => setAddPrice(e.target.value)}
                                placeholder="0.00"
                                className="w-20 px-2 py-1 rounded-lg text-sm font-semibold text-right tabular-nums focus:outline-none"
                                style={{ background: "var(--bg)", border: "1px solid var(--border)" }}
                              />
                            </div>
                          </div>

                          <label className="block space-y-1.5">
                            <span style={{ color: "var(--muted)" }}>股数（几股）</span>
                            <input
                              type="number"
                              step="0.001"
                              min="0"
                              value={addShares}
                              onChange={(e) => setAddShares(e.target.value)}
                              className="w-full px-3.5 py-2.5 rounded-xl text-sm tabular-nums focus:outline-none"
                              style={{ background: "var(--bg)", border: "1px solid var(--border)" }}
                            />
                          </label>

                          <div
                            className="pt-3 flex items-baseline justify-between tabular-nums"
                            style={{ borderTop: "1px solid var(--border)" }}
                          >
                            <span style={{ color: "var(--muted)" }}>总价</span>
                            <span className="text-xl font-semibold">
                              {fmtMoney((parseFloat(addPrice) || 0) * (parseFloat(addShares) || 0))}
                            </span>
                          </div>

                          <div className="pt-1 space-y-2">
                            <div className="text-center" style={{ color: "var(--muted)" }}>
                              是否添加？
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                              <button
                                type="button"
                                onClick={() => setTradeMode(null)}
                                className="py-2.5 rounded-full text-sm font-medium cursor-pointer"
                                style={{ border: "1px solid var(--border)" }}
                              >
                                否
                              </button>
                              <button
                                type="button"
                                onClick={confirmAddHolding}
                                className="py-2.5 rounded-full text-sm font-semibold cursor-pointer"
                                style={{ background: "var(--fg)", color: "var(--bg)" }}
                              >
                                是
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        (() => {
                          const curH = holdings.find((x) => x.ticker === reduceTicker) || holdings[0];
                          const curP = curH ? myQuotes[curH.ticker]?.price ?? curH.avgCost : 0;
                          const sh = curH ? Math.min(curH.shares, Math.max(0, parseFloat(reduceShares) || 0)) : 0;
                          const remain = curH ? Math.max(0, Math.round((curH.shares - sh) * 1000) / 1000) : 0;
                          return (
                            <div className="space-y-3.5 text-xs">
                              <label className="block space-y-1.5">
                                <span style={{ color: "var(--muted)" }}>选择要减少的股票</span>
                                <select
                                  value={reduceTicker}
                                  onChange={(e) => {
                                    const tk = e.target.value;
                                    setReduceTicker(tk);
                                    const found = holdings.find((x) => x.ticker === tk);
                                    if (found) setReduceShares(String(Math.min(1, found.shares)));
                                  }}
                                  className="w-full px-3.5 py-2.5 rounded-xl text-sm focus:outline-none"
                                  style={{ background: "var(--bg)", border: "1px solid var(--border)" }}
                                >
                                  {holdings.map((h) => (
                                    <option key={h.ticker} value={h.ticker}>
                                      {h.ticker}（持有 {h.shares} 股 · {fmtMoney(myQuotes[h.ticker]?.price ?? h.avgCost)}）
                                    </option>
                                  ))}
                                </select>
                              </label>

                              <div
                                className="rounded-xl p-3 flex items-center justify-between tabular-nums"
                                style={{ background: "color-mix(in srgb, var(--fg) 3%, transparent)" }}
                              >
                                <span style={{ color: "var(--muted)" }}>
                                  当前持有：{curH?.shares ?? 0} 股 · 现价 {fmtMoney(curP)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => curH && setReduceShares(String(curH.shares))}
                                  className="underline font-medium cursor-pointer"
                                >
                                  全部清仓
                                </button>
                              </div>

                              <label className="block space-y-1.5">
                                <span style={{ color: "var(--muted)" }}>减少股数（几股）</span>
                                <input
                                  type="number"
                                  step="0.001"
                                  min="0"
                                  value={reduceShares}
                                  onChange={(e) => setReduceShares(e.target.value)}
                                  className="w-full px-3.5 py-2.5 rounded-xl text-sm tabular-nums focus:outline-none"
                                  style={{ background: "var(--bg)", border: "1px solid var(--border)" }}
                                />
                              </label>

                              <div
                                className="pt-3 space-y-1 tabular-nums"
                                style={{ borderTop: "1px solid var(--border)" }}
                              >
                                <div className="flex items-baseline justify-between">
                                  <span style={{ color: "var(--muted)" }}>减少总价</span>
                                  <span className="text-xl font-semibold">{fmtMoney(sh * curP)}</span>
                                </div>
                                <div className="text-right" style={{ color: "var(--muted)" }}>
                                  {remain <= 0 ? "减少后：全部清仓移除" : `减少后剩余：${remain} 股`}
                                </div>
                              </div>

                              <div className="pt-1 space-y-2">
                                <div className="text-center" style={{ color: "var(--muted)" }}>
                                  是否减少？
                                </div>
                                <div className="grid grid-cols-2 gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => setTradeMode(null)}
                                    className="py-2.5 rounded-full text-sm font-medium cursor-pointer"
                                    style={{ border: "1px solid var(--border)" }}
                                  >
                                    否
                                  </button>
                                  <button
                                    type="button"
                                    onClick={confirmReduceHolding}
                                    className="py-2.5 rounded-full text-sm font-semibold cursor-pointer"
                                    style={{ background: "var(--red)", color: "#fff" }}
                                  >
                                    是
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })()
                      )}
                    </div>
                  </div>
                )}

                {/* Portfolio Pie Chart + Tech/Defensive Rebalance Advice */}
                {(() => {
                  const colors = ["#00c805", "#3b82f6", "#f59e0b", "#ec4899", "#8b5cf6", "#14b8a6"];
                  let techVal = 0;
                  let defVal = 0;
                  const slices = holdings
                    .map((h) => {
                      const q = myQuotes[h.ticker];
                      const val = h.shares * (q?.price ?? h.avgCost);
                      const cat = q?.category || (h.ticker === "SPMO" || h.ticker === "VOO" ? "etf" : "tech");
                      if (cat === "tech") techVal += val;
                      else if (cat === "defensive") defVal += val;
                      return { ticker: h.ticker, val };
                    })
                    .sort((a, b) => b.val - a.val);

                  const total = Math.max(portfolioStats.totalVal, 0.01);
                  const techPct = (techVal / total) * 100;
                  const defPct = (defVal / total) * 100;
                  const needDef25 = Math.max(0, Math.ceil((0.25 * total - defVal) / 0.75));
                  const needNonTech60 = Math.max(0, Math.ceil(techVal / 0.6 - total));
                  const recDefHigh = Math.max(needDef25, needNonTech60);
                  const needTech = techPct < 55 ? Math.ceil((0.55 * total - techVal) / 0.45) : 0;

                  const r = 56;
                  const circ = 2 * Math.PI * r;
                  let offset = 0;

                  return (
                    <div
                      className="rounded-2xl p-5 sm:p-6 space-y-5"
                      style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold">持仓分布与加仓建议</h3>
                        <span className="text-xs" style={{ color: "var(--muted)" }}>
                          目标：科技≤60% · 防守≥25%
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row items-center gap-6">
                        <svg viewBox="0 0 160 160" className="w-40 h-40 shrink-0 block">
                          {slices.map((sl, i) => {
                            const dash = (sl.val / total) * circ;
                            const curOffset = offset;
                            offset += dash;
                            return (
                              <circle
                                key={sl.ticker}
                                cx={80}
                                cy={80}
                                r={r}
                                fill="none"
                                stroke={colors[i % colors.length]}
                                strokeWidth={22}
                                strokeDasharray={`${dash.toFixed(2)} ${(circ - dash).toFixed(2)}`}
                                strokeDashoffset={-curOffset}
                                transform="rotate(-90 80 80)"
                              />
                            );
                          })}
                          <text x={80} y={76} textAnchor="middle" fill="var(--fg)" fontSize={14} fontWeight={600}>
                            {techPct.toFixed(0)}%
                          </text>
                          <text x={80} y={94} textAnchor="middle" fill="var(--muted)" fontSize={12}>
                            科技占比
                          </text>
                        </svg>

                        <div className="w-full grid grid-cols-2 gap-x-4 gap-y-2 text-xs tabular-nums">
                          {slices.map((sl, i) => (
                            <button
                              key={sl.ticker}
                              type="button"
                              onClick={() => openDetail(sl.ticker)}
                              className="flex items-center justify-between gap-2 py-1 text-left cursor-pointer"
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ background: colors[i % colors.length] }}
                                />
                                <span className="font-medium truncate">{sl.ticker}</span>
                              </span>
                              <span style={{ color: "var(--muted)" }}>{((sl.val / total) * 100).toFixed(1)}%</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div
                        className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 text-xs"
                        style={{ borderTop: "1px solid var(--border)" }}
                      >
                        <div
                          className="rounded-xl p-3.5 space-y-1.5"
                          style={{ background: "color-mix(in srgb, var(--fg) 3%, transparent)" }}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold">建议加仓 · 防守股</span>
                            <span className="px-2 py-0.5 rounded-full font-medium" style={verdictBadgeStyle("buy")}>
                              当前 {defPct.toFixed(1)}%
                            </span>
                          </div>
                          <div className="text-base font-semibold tabular-nums" style={{ color: "var(--green)" }}>
                            {needDef25 > 0 ? `+${fmtMoney(needDef25)} ~ ${fmtMoney(recDefHigh)}` : "配比已达标"}
                          </div>
                          <p style={{ color: "var(--muted)" }}>
                            {needDef25 > 0
                              ? "不卖现有股票前提下，按锚点分批买 JNJ / UNH / PG / KO，把防守占比拉到 25%+。"
                              : "防守仓位充足，按锚点正常定投即可。"}
                          </p>
                        </div>

                        <div
                          className="rounded-xl p-3.5 space-y-1.5"
                          style={{ background: "color-mix(in srgb, var(--fg) 3%, transparent)" }}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold">建议加仓 · 科技股</span>
                            <span
                              className="px-2 py-0.5 rounded-full font-medium"
                              style={verdictBadgeStyle(techPct > 65 ? "wait" : "buy")}
                            >
                              当前 {techPct.toFixed(1)}%
                            </span>
                          </div>
                          <div
                            className="text-base font-semibold tabular-nums"
                            style={{ color: techPct > 65 ? "var(--amber)" : "var(--fg)" }}
                          >
                            {needTech > 0 ? `+${fmtMoney(needTech)}` : "$0（暂缓大额加仓）"}
                          </div>
                          <p style={{ color: "var(--muted)" }}>
                            {techPct > 65
                              ? `科技占比已超 60% 上限（当前 ${techPct.toFixed(1)}%），新资金优先补防守股；仅遇「非常值得买」深锚时最多补 1 股。`
                              : "科技占比健康，到锚点可按规矩每档买 1 股。"}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                <div
                  className="rounded-2xl overflow-hidden divide-y"
                  style={{ background: "var(--card)", border: "1px solid var(--border)", borderColor: "var(--border)" }}
                >
                  {holdings.map((h) => {
                    const q = myQuotes[h.ticker];
                    const price = q?.price ?? h.avgCost;
                    const ev = q ? evaluateAnchors(q) : null;
                    const al = getHoldingAlert(h.ticker);
                    const triggered = al && (al.type === "sell" || al.type === "risk");
                    const val = h.shares * price;
                    const pnl = val - h.shares * h.avgCost;
                    const pnlPct = ((price - h.avgCost) / h.avgCost) * 100;
                    return (
                      <button
                        key={h.ticker}
                        type="button"
                        onClick={() => openDetail(h.ticker)}
                        className="w-full text-left px-5 py-4 flex items-center justify-between gap-3 cursor-pointer"
                        style={{ borderColor: "var(--border)" }}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            {triggered && (
                              <span
                                className="inline-flex items-center justify-center w-4 h-4 rounded-full text-xs font-bold shrink-0"
                                style={{ background: "var(--red)", color: "#fff" }}
                              >
                                !
                              </span>
                            )}
                            <span className="text-sm font-semibold">{h.ticker}</span>
                            {ev && (
                              <span className="px-2 py-0.5 rounded-full text-xs font-medium" style={verdictBadgeStyle(ev.verdict)}>
                                {ev.verdictText}
                              </span>
                            )}
                            {triggered && (
                              <span className="px-2 py-0.5 rounded-full text-xs font-medium" style={sentimentBadgeStyle("bear")}>
                                {al.type === "sell" ? "建议卖出" : "风险提醒"}
                              </span>
                            )}
                          </div>
                          <div className="text-xs mt-0.5 tabular-nums" style={{ color: "var(--muted)" }}>
                            {h.shares} 股 · 买 {ev ? fmtMoney(ev.buy1.price) : "—"} · 卖警 {al ? fmtMoney(al.target) : "—"}
                          </div>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <div className="text-sm font-semibold">{fmtMoney(val)}</div>
                          <div className="text-xs font-medium" style={{ color: pnl >= 0 ? "var(--green)" : "var(--red)" }}>
                            {pnl >= 0 ? "+" : "-"}
                            {fmtMoney(Math.abs(pnl))} ({fmtPct(pnlPct)})
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* TAB 3: 推荐 */}
            {tab === "recommend" && (
              <section className="space-y-6">
                <div
                  className="rounded-2xl p-6 sm:p-7 space-y-3"
                  style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs" style={{ color: "var(--muted)" }}>
                      今日行动建议
                    </span>
                    <span
                      className="px-2.5 py-0.5 rounded-full text-xs font-semibold"
                      style={{ background: "color-mix(in srgb, var(--amber) 16%, transparent)", color: "var(--amber)" }}
                    >
                      {dailyAdvice.tag}
                    </span>
                  </div>
                  <p className="text-xl sm:text-2xl font-semibold tracking-tight leading-snug">{dailyAdvice.headline}</p>
                  <p className="text-xs" style={{ color: "var(--muted)" }}>
                    到买入价 = 值得买 · 到加仓价 = 非常值得买 · 日跌超 5% 等一天 · 每档买 1 股
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold">今日已到价（可买 1 股）</h2>
                    <span className="text-xs" style={{ color: "var(--muted)" }}>
                      {recGroups.buys.length} 只
                    </span>
                  </div>
                  {recGroups.buys.length > 0 ? (
                    <div className="space-y-3">{recGroups.buys.map((x) => renderStockCard(x.s))}</div>
                  ) : (
                    <div
                      className="rounded-2xl p-5 text-xs text-center"
                      style={{ background: "var(--card)", border: "1px solid var(--border)", color: "var(--muted)" }}
                    >
                      {loading ? "计算中..." : "今日无到价标的，只需等待。"}
                    </div>
                  )}
                </div>

                {recGroups.near.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="text-sm font-semibold">快到买入价（差不到 5%）</h2>
                    <div
                      className="rounded-2xl divide-y overflow-hidden"
                      style={{ background: "var(--card)", border: "1px solid var(--border)", borderColor: "var(--border)" }}
                    >
                      {recGroups.near.map(({ s, ev }) => (
                        <button
                          key={s.ticker}
                          type="button"
                          onClick={() => openDetail(s)}
                          className="w-full text-left px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer"
                          style={{ borderColor: "var(--border)" }}
                        >
                          <div>
                            <div className="text-sm font-semibold">{s.ticker}</div>
                            <div className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                              买入价 {fmtMoney(ev.buy1.price)}（{ev.buy1.label}）
                            </div>
                          </div>
                          <div className="text-right tabular-nums">
                            <div className="text-sm font-semibold">{fmtMoney(s.price)}</div>
                            <div className="text-xs" style={{ color: "var(--muted)" }}>
                              只差 {ev.gapPctToBuy1.toFixed(2)}%
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {recGroups.dropped.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="text-sm font-semibold">今日跌超 5%（按规矩等一天）</h2>
                    <div
                      className="rounded-2xl divide-y overflow-hidden"
                      style={{ background: "var(--card)", border: "1px solid var(--border)", borderColor: "var(--border)" }}
                    >
                      {recGroups.dropped.map(({ s, ev }) => (
                        <button
                          key={s.ticker}
                          type="button"
                          onClick={() => openDetail(s)}
                          className="w-full text-left px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer"
                          style={{ borderColor: "var(--border)" }}
                        >
                          <div>
                            <div className="text-sm font-semibold">{s.ticker}</div>
                            <div className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                              买入价 {fmtMoney(ev.buy1.price)}（{ev.buy1.label}）
                            </div>
                          </div>
                          <div className="text-right tabular-nums">
                            <div className="text-sm font-semibold">{fmtMoney(s.price)}</div>
                            <div className="text-xs font-medium" style={{ color: "var(--red)" }}>
                              {fmtPct(s.dayChg)}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* TAB 4: 名人 (比尔·阿克曼 / 木头姐 / 伯克希尔 / 大空头) */}
            {tab === "gurus" && (
              <section className="space-y-5">
                <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
                  {GURUS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setSelectedGuruId(g.id)}
                      className="px-3.5 py-2 rounded-full font-medium whitespace-nowrap cursor-pointer transition-colors"
                      style={
                        selectedGuruId === g.id
                          ? { background: "var(--fg)", color: "var(--bg)" }
                          : { background: "var(--card)", border: "1px solid var(--border)", color: "var(--muted)" }
                      }
                    >
                      {g.name}
                    </button>
                  ))}
                </div>

                {(() => {
                  const g = GURUS.find((x) => x.id === selectedGuruId) || GURUS[0];
                  return (
                    <div className="space-y-4">
                      <div
                        className="rounded-2xl p-5 sm:p-6 space-y-2"
                        style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-lg font-semibold">
                              {g.name} · <span className="text-sm font-normal" style={{ color: "var(--muted)" }}>{g.fund}</span>
                            </div>
                            <div className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                              {g.handle} · 规模 {g.aum} · {g.style}
                            </div>
                          </div>
                          <span
                            className="px-2.5 py-1 rounded-full text-xs"
                            style={{ background: "color-mix(in srgb, var(--fg) 7%, transparent)", color: "var(--muted)" }}
                          >
                            最近更新：{g.updatedAt}
                          </span>
                        </div>
                        <p className="text-sm leading-relaxed pt-1">{g.summary}</p>
                      </div>

                      <div
                        className="rounded-2xl overflow-hidden divide-y"
                        style={{ background: "var(--card)", border: "1px solid var(--border)", borderColor: "var(--border)" }}
                      >
                        {g.moves.map((m) => {
                          const q = myQuotes[m.ticker];
                          const ev = q ? evaluateAnchors(q) : null;
                          return (
                            <button
                              key={`${g.id}-${m.ticker}`}
                              type="button"
                              onClick={() => openDetail(m.ticker)}
                              className="w-full text-left px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer"
                              style={{ borderColor: "var(--border)" }}
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-semibold">{m.ticker}</span>
                                  <span className="px-2 py-0.5 rounded-full text-xs font-medium" style={guruActionStyle(m.action)}>
                                    {m.action}
                                  </span>
                                  {m.weight && (
                                    <span className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                                      仓位 {m.weight}
                                    </span>
                                  )}
                                  {ev && (
                                    <span className="px-2 py-0.5 rounded-full text-xs font-medium" style={verdictBadgeStyle(ev.verdict)}>
                                      {ev.verdictText}
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs" style={{ color: "var(--muted)" }}>
                                  {m.note}
                                </div>
                              </div>
                              <div className="text-right shrink-0 tabular-nums">
                                {q ? (
                                  <>
                                    <div className="text-sm font-semibold">{fmtMoney(q.price)}</div>
                                    <div className="text-xs font-medium" style={{ color: q.dayChg >= 0 ? "var(--green)" : "var(--red)" }}>
                                      {fmtPct(q.dayChg)}
                                    </div>
                                  </>
                                ) : (
                                  <span className="text-xs" style={{ color: "var(--muted)" }}>
                                    点看实时锚 →
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </section>
            )}

            {/* TAB 5: 搜索 */}
            {tab === "search" && (
              <section className="space-y-5">
                <div
                  className="rounded-2xl px-4 py-3 flex items-center gap-3"
                  style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                >
                  <span style={{ color: "var(--muted)" }}>🔍</span>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="搜全美任意股票或 ETF 代码，如 VOO、MSFT、JNJ、COST、PLTR..."
                    className="w-full bg-transparent text-sm focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="text-xs cursor-pointer shrink-0"
                      style={{ color: "var(--muted)" }}
                    >
                      清除
                    </button>
                  )}
                </div>

                {searching && (
                  <div className="text-xs px-1" style={{ color: "var(--muted)" }}>
                    正在实时查询并按三锚算价...
                  </div>
                )}

                <div className="space-y-3">
                  {(searchQuery.trim() ? searchResults : marketStocks).map((s) => renderStockCard(s))}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom 5-Tab Bar */}
      <nav
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 h-16 flex items-center justify-around px-1 text-xs backdrop-blur"
        style={{ background: "color-mix(in srgb, var(--card) 94%, transparent)", borderTop: "1px solid var(--border)" }}
      >
        {(
          [
            ["home", "首页"],
            ["mine", "我的"],
            ["recommend", "推荐"],
            ["gurus", "名人"],
            ["search", "搜索"],
          ] as [TabKey, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setDetailStock(null);
              setDetailTicker(null);
              setDetailError(null);
              setTab(key);
            }}
            className="px-3.5 py-1.5 rounded-full font-medium cursor-pointer"
            style={
              tab === key && !detailTicker
                ? { background: "var(--fg)", color: "var(--bg)" }
                : { color: "var(--muted)" }
            }
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
