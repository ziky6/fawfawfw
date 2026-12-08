"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { computeSentiment, evaluateAnchors, EvaluationResult, LiveStockData, predictTodayMove } from "@/lib/anchors";
import { getSavedCalibrationMultiplier, getYesterdayPredBadge } from "@/lib/dailyReview";
import { DEFAULT_FAVORITES, DEFAULT_HOLDINGS, Holding } from "@/lib/defaults";
import { GURUS, GuruMove } from "@/lib/gurus";
import StockChart from "@/components/StockChart";
import { GuruAvatar, StockLogo, StockTitle } from "@/components/StockLogo";
import { WhyCard } from "@/components/WhyCard";
import { DeepBuyAnalyzer } from "@/components/DeepBuyAnalyzer";
import { SellPlanCard } from "@/components/SellPlanCard";
import { SyncModal, type SyncBundle } from "@/components/SyncModal";
import { DailyReviewCard } from "@/components/DailyReviewCard";
import { SplashScreen } from "@/components/SplashScreen";
import { RollingPrice } from "@/components/RollingPrice";
import { GURU_AVATARS } from "@/lib/stockMeta";
import { OnboardingWizard } from "@/components/OnboardingWizard";
import { DEFAULT_FX_RATES, getRegion, RegionCode, REGIONS, UserProfile } from "@/lib/regions";

type TabKey = "home" | "mine" | "recommend" | "gurus" | "search";

interface MarketNews {
  title: string;
  originalTitle?: string;
  publisher?: string;
  sourceType?: "major" | "x" | "cn";
  sourceTag?: string;
  link?: string;
  tickers: string[];
  time?: string;
  credibility?: "credible" | "caution" | "unreliable";
  credibilityLabel?: string;
  credibilityReason?: string;
  bullishTickers?: string[];
  bearishTickers?: string[];
  impactSummary?: string;
}

interface DailyAdvice {
  tag: string;
  headline: string;
  avgTech: number;
  avgDef: number;
}

const HOLDINGS_KEY = "ws_hq_holdings_v1";
const FAVORITES_KEY = "ws_hq_favorites_v2";
const PROFILE_KEY = "ws_hq_profile_v1";
const DEFAULT_REGION: RegionCode = "CA";
const AUTO_OPEN_WIZARD = false;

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
  const [guruView, setGuruView] = useState<"menu" | "person" | "institution">("menu");
  const [selectedGuruId, setSelectedGuruId] = useState<string>("ackman");
  const [recView, setRecView] = useState<"menu" | "favorites" | "today">("menu");

  const [holdings, setHoldings] = useState<Holding[]>(DEFAULT_HOLDINGS);
  const [favorites, setFavorites] = useState<string[]>(DEFAULT_FAVORITES);
  const [favSortOrder, setFavSortOrder] = useState<"desc" | "asc">("desc");
  const [openFavGroups, setOpenFavGroups] = useState<Record<"strong_buy" | "buy" | "wait", boolean>>({
    strong_buy: true,
    buy: true,
    wait: false,
  });
  const [showAllocPanel, setShowAllocPanel] = useState(false);
  const [expandedNewsIdx, setExpandedNewsIdx] = useState<number | null>(null);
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
  const [fxRates, setFxRates] = useState<Record<string, number>>(DEFAULT_FX_RATES);
  const [userProfile, setUserProfile] = useState<UserProfile>({
    region: DEFAULT_REGION,
    experience: "intermediate",
    budgetUsd: 5000,
    etfPct: 35,
    defPct: 25,
    techPct: 40,
    risk: "balanced",
    completed: false,
  });
  const [wizardOpen, setWizardOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncKey, setSyncKey] = useState<string>("");
  const [cloudStatus, setCloudStatus] = useState<string>("");
  const syncReadyRef = useRef(false);

  const buildSyncBundle = useCallback((): SyncBundle => {
    let cycles: string | null = null;
    let params: string | null = null;
    try {
      cycles = localStorage.getItem("personal_ws_hq_real_cycles_v4");
      params = localStorage.getItem("personal_ws_hq_stable_params_v4");
    } catch {}
    return {
      holdings,
      favorites,
      region: userProfile.region,
      cycles,
      params,
      updatedAt: Date.now(),
    };
  }, [holdings, favorites, userProfile.region]);

  const applySyncBundle = useCallback((data: SyncBundle) => {
    if (Array.isArray(data.holdings)) {
      setHoldings(data.holdings);
      try { localStorage.setItem(HOLDINGS_KEY, JSON.stringify(data.holdings)); } catch {}
    }
    if (Array.isArray(data.favorites)) {
      setFavorites(data.favorites);
      try { localStorage.setItem(FAVORITES_KEY, JSON.stringify(data.favorites)); } catch {}
    }
    if (data.region) {
      setUserProfile((p) => {
        const next = { ...p, region: data.region as RegionCode };
        try { localStorage.setItem(PROFILE_KEY, JSON.stringify(next)); } catch {}
        return next;
      });
    }
    try {
      if (data.cycles) localStorage.setItem("personal_ws_hq_real_cycles_v4", data.cycles);
      if (data.params) localStorage.setItem("personal_ws_hq_stable_params_v4", data.params);
    } catch {}
  }, []);

  const pullFromCloud = useCallback(async (keyOverride?: string) => {
    const k = (keyOverride ?? syncKey).trim();
    if (!k) return;
    try {
      const r = await fetch(`/api/sync?key=${encodeURIComponent(k)}&_t=${Date.now()}`, { cache: "no-store" });
      if (!r.ok) return;
      const j = await r.json();
      if (!j.configured) {
        setCloudStatus("尚未配置 Upstash 环境变量（可先使用左侧一键同步码）");
        return;
      }
      if (j.data) {
        applySyncBundle(j.data as SyncBundle);
        setCloudStatus(`✅ 已从云端同步（${new Date().toLocaleTimeString("zh-CN", { hour12: false })}）`);
      } else {
        setCloudStatus("云端暂无该口令数据，请先点「绑定并上传」");
      }
    } catch {
      setCloudStatus("云同步网络暂时不可用");
    }
  }, [syncKey, applySyncBundle]);

  const pushToCloud = useCallback(async (keyOverride?: string) => {
    const k = (keyOverride ?? syncKey).trim();
    if (!k) return;
    try {
      const r = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: k, data: buildSyncBundle() }),
      });
      if (!r.ok) return;
      const j = await r.json();
      if (!j.configured) {
        setCloudStatus("尚未配置 Upstash 环境变量（可先使用左侧一键同步码）");
      } else if (j.ok) {
        setCloudStatus(`✅ 已自动备份到云端（${new Date().toLocaleTimeString("zh-CN", { hour12: false })}）`);
      }
    } catch {}
  }, [syncKey, buildSyncBundle]);

  useEffect(() => {
    try {
      const savedKey = localStorage.getItem("personal_ws_hq_sync_key_v1") || "";
      if (savedKey) {
        setSyncKey(savedKey);
        pullFromCloud(savedKey).finally(() => { syncReadyRef.current = true; });
      } else {
        syncReadyRef.current = true;
      }
    } catch {
      syncReadyRef.current = true;
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!syncKey || !syncReadyRef.current) return;
    const t = setTimeout(() => { pushToCloud(syncKey); }, 1200);
    return () => clearTimeout(t);
  }, [holdings, favorites, userProfile.region, syncKey, pushToCloud]);


  useEffect(() => {
    try {
      const raw = localStorage.getItem(PROFILE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.region) {
          setUserProfile((prev) => ({ ...prev, ...parsed }));
          return;
        }
      }
      if (AUTO_OPEN_WIZARD) setWizardOpen(true);
    } catch {
      if (AUTO_OPEN_WIZARD) setWizardOpen(true);
    }
  }, []);

  const saveProfile = useCallback((next: UserProfile) => {
    setUserProfile(next);
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
    } catch {}
  }, []);

  const activeRegion = getRegion(userProfile.region);
  const activeFxRate = fxRates[activeRegion.currency] || activeRegion.defaultRate;

  const [loading, setLoading] = useState(true);

  // Add / Reduce Holding Modal state
  const [tradeMode, setTradeMode] = useState<"add" | "reduce" | null>(null);
  const [addTicker, setAddTicker] = useState("");
  const [addFoundName, setAddFoundName] = useState("");
  const [addPrice, setAddPrice] = useState("");
  const [addShares, setAddShares] = useState("1");
  const [addFetching, setAddFetching] = useState(false);
  const addPriceEditedRef = useRef(false);

  const [reduceTicker, setReduceTicker] = useState("");
  const [reduceShares, setReduceShares] = useState("1");

  // Auto-lookup live quote ONLY when ticker changes (never overwrite user's typed buy price on live ticks)
  useEffect(() => {
    if (tradeMode !== "add") return;
    addPriceEditedRef.current = false;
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
      if (!addPriceEditedRef.current) setAddPrice(cached.price.toFixed(2));
    }
    setAddFetching(true);
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/quote?symbol=${encodeURIComponent(tk)}`, { cache: "no-store" });
        if (res.ok && !cancelled) {
          const data = await res.json();
          const st: LiveStockData | undefined = data.stocks?.[0];
          if (st) {
            setAddFoundName(st.name);
            if (!addPriceEditedRef.current) setAddPrice(st.price.toFixed(2));
            setMyQuotes((prev) => ({ ...prev, [st.ticker]: st }));
          }
        }
      } finally {
        if (!cancelled) setAddFetching(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [addTicker, tradeMode]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const toggleFavorite = useCallback((ticker: string, e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    const tk = ticker.trim().toUpperCase();
    if (!tk) return;
    setFavorites((prev) => {
      const exists = prev.includes(tk);
      const next = exists ? prev.filter((x) => x !== tk) : [tk, ...prev];
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  // Load saved holdings & favorites from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(HOLDINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) setHoldings(parsed);
      }
      const rawFav = localStorage.getItem(FAVORITES_KEY);
      if (rawFav) {
        const parsedFav = JSON.parse(rawFav);
        if (Array.isArray(parsedFav)) {
          setFavorites(parsedFav.map((x) => String(x).toUpperCase()).filter(Boolean));
        }
      }
    } catch {}
  }, []);

  const [priceFlash, setPriceFlash] = useState<Record<string, "up" | "down">>({});

  const quotesRef = useRef<Record<string, LiveStockData>>({});
  const quoteInFlightRef = useRef(false);
  const marketInFlightRef = useRef(false);
  const detailTickerRef = useRef<string | null>(null);
  detailTickerRef.current = detailTicker;

  const [predHourKey, setPredHourKey] = useState(() => {
    const n = new Date();
    return `${n.getFullYear()}-${n.getMonth()}-${n.getDate()}-${n.getHours()}`;
  });

  // Auto-trigger hourly prediction recalculation at every HH:00
  useEffect(() => {
    const hTimer = setInterval(() => {
      const n = new Date();
      const key = `${n.getFullYear()}-${n.getMonth()}-${n.getDate()}-${n.getHours()}`;
      setPredHourKey((prev) => (prev === key ? prev : key));
    }, 30000);
    return () => clearInterval(hTimer);
  }, []);

  const mergeQuotesWithFlash = useCallback((incoming: LiveStockData[]) => {
    if (!incoming || incoming.length === 0) return;
    const prev = quotesRef.current;
    const next: Record<string, LiveStockData> = { ...prev };
    const flashes: Record<string, "up" | "down"> = {};
    let changed = false;

    for (const s of incoming) {
      const old = prev[s.ticker];
      if (!old || old.price !== s.price || old.dayChg !== s.dayChg) {
        changed = true;
        if (old && old.price !== s.price) {
          flashes[s.ticker] = s.price > old.price ? "up" : "down";
        }
      }
      next[s.ticker] = s;
    }

    quotesRef.current = next;
    if (changed) {
      setMyQuotes(next);
      // Keep open detail stock price ticking live in real time
      const dt = detailTickerRef.current;
      if (dt && next[dt]) {
        const freshQuote = next[dt];
        setDetailStock((cur) =>
          cur && cur.ticker === dt
            ? {
                ...cur,
                price: freshQuote.price,
                dayChg: freshQuote.dayChg,
                dayChgAbs: freshQuote.dayChgAbs,
                marketSession: freshQuote.marketSession || cur.marketSession,
                extendedTime: freshQuote.extendedTime || cur.extendedTime,
              }
            : cur
        );
      }
    }

    if (Object.keys(flashes).length > 0) {
      setPriceFlash((pf) => ({ ...pf, ...flashes }));
      setTimeout(() => {
        setPriceFlash((pf) => {
          const cleaned = { ...pf };
          for (const k of Object.keys(flashes)) delete cleaned[k];
          return cleaned;
        });
      }, 850);
    }
  }, []);

  const [newsRefreshing, setNewsRefreshing] = useState(false);

  const fetchMarket = useCallback(async (force = false) => {
    if (marketInFlightRef.current && !force) return;
    marketInFlightRef.current = true;
    setNewsRefreshing(true);
    try {
      const hParam = Array.from(new Set([...holdings.map((h) => h.ticker), ...favorites])).join(",");
      const res = await fetch(
        `/api/market?holdings=${encodeURIComponent(hParam)}&region=${encodeURIComponent(userProfile.region)}&_t=${Date.now()}`,
        { cache: "no-store", signal: AbortSignal.timeout(12000) }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.stocks)) {
        setMarketStocks(data.stocks);
        mergeQuotesWithFlash(data.stocks as LiveStockData[]);
      }
      if (Array.isArray(data.news)) setNews(data.news);
      if (data.dailyAdvice) setDailyAdvice(data.dailyAdvice);
      if (typeof data.usdToCad === "number" && data.usdToCad > 0) setUsdToCad(data.usdToCad);
      if (data.fxRates && typeof data.fxRates === "object") {
        setFxRates((prev) => ({ ...prev, ...data.fxRates }));
      }
      setLastUpdated(new Date().toLocaleTimeString("zh-CN", { hour12: false }));
    } catch {
    } finally {
      marketInFlightRef.current = false;
      setLoading(false);
      setNewsRefreshing(false);
    }
  }, [holdings, favorites, userProfile.region, mergeQuotesWithFlash]);

  const fetchHoldingsQuotes = useCallback(async () => {
    if (quoteInFlightRef.current) return;
    const baseList = [...holdings.map((h) => h.ticker), ...favorites];
    if (detailTickerRef.current) baseList.unshift(detailTickerRef.current);
    const syms = Array.from(new Set(baseList)).slice(0, 80).join(",");
    if (!syms) return;
    quoteInFlightRef.current = true;
    try {
      const res = await fetch(`/api/quote?symbols=${encodeURIComponent(syms)}&_t=${Date.now()}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(8500),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.stocks)) {
        mergeQuotesWithFlash(data.stocks as LiveStockData[]);
        setLastUpdated(new Date().toLocaleTimeString("zh-CN", { hour12: false }));
      }
    } catch {
    } finally {
      quoteInFlightRef.current = false;
    }
  }, [holdings, favorites, mergeQuotesWithFlash]);

  // Smooth PWA-safe live polling (pauses when hidden, wakes immediately on foreground/focus/online)
  useEffect(() => {
    fetchHoldingsQuotes();
    fetchMarket();

    const timer = setInterval(() => {
      if (document.visibilityState === "visible") fetchHoldingsQuotes();
    }, 6000);
    const marketTimer = setInterval(() => {
      if (document.visibilityState === "visible") fetchMarket();
    }, 25000);

    const onWake = () => {
      if (document.visibilityState === "visible") {
        quoteInFlightRef.current = false;
        fetchHoldingsQuotes();
        fetchMarket();
      }
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    window.addEventListener("pageshow", onWake);
    window.addEventListener("online", onWake);

    return () => {
      clearInterval(timer);
      clearInterval(marketTimer);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
      window.removeEventListener("pageshow", onWake);
      window.removeEventListener("online", onWake);
    };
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
    return { totalVal, totalCost, pnl, pnlPct };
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

  // Personalized daily advice tailored to THIS user's actual holdings & favorites
  const personalizedAdvice = useMemo(() => {
    const mktStrong = recGroups.buys.filter((x) => x.ev.verdict === "strong_buy");
    const mktDefBuys = recGroups.buys.filter((x) => x.s.category === "defensive");

    // 1. User has zero holdings yet (new public/parents/friends user)
    if (holdings.length === 0) {
      const favQuotes = favorites.map((tk) => myQuotes[tk]).filter((x): x is LiveStockData => Boolean(x));
      const favBuys = favQuotes.filter((q) => {
        const v = evaluateAnchors(q).verdict;
        return v === "strong_buy" || v === "buy";
      });
      if (favBuys.length > 0) {
        const names = favBuys.slice(0, 3).map((x) => x.ticker).join("、");
        return {
          tag: "收藏有买点",
          headline: `你暂未录入持仓；收藏里的 ${names} 等 ${favBuys.length} 只已到买点，可去「我的」点 + 增加开始建仓。`,
          tone: "green" as const,
        };
      }
      if (mktStrong.length > 0) {
        const names = mktStrong.slice(0, 3).map((x) => x.s.ticker).join("、");
        return {
          tag: "适合建底仓",
          headline: `你暂未录入持仓；当前全市场有 ${mktStrong.length} 只跌到深度买点（如 ${names}），可先在「我的」建底仓。`,
          tone: "green" as const,
        };
      }
      return {
        tag: "先建持仓",
        headline: "你暂未录入持仓；可去「我的」点 + 增加记录股票，或去「推荐」挑低估标的，我会按你的仓位定制建议。",
        tone: "amber" as const,
      };
    }

    // 2. Analyze THIS user's actual holdings
    let totalVal = 0;
    let techVal = 0;
    let defVal = 0;
    const myDropped5: string[] = [];
    const myStrongBuys: string[] = [];
    const myBuys: string[] = [];
    const mySellAlerts: string[] = [];

    for (const h of holdings) {
      const q = myQuotes[h.ticker];
      const price = q?.price ?? h.avgCost;
      const val = h.shares * price;
      totalVal += val;
      if (q) {
        if (q.category === "tech") techVal += val;
        else if (q.category === "defensive") defVal += val;
        const ev = evaluateAnchors(q);
        if (ev.dropOver5) myDropped5.push(h.ticker);
        else if (ev.verdict === "strong_buy") myStrongBuys.push(h.ticker);
        else if (ev.verdict === "buy") myBuys.push(h.ticker);
        if (h.sellTarget && price >= h.sellTarget) mySellAlerts.push(h.ticker);
      }
    }

    const techPct = totalVal > 0 ? Math.round((techVal / totalVal) * 100) : 0;
    const defPct = totalVal > 0 ? Math.round((defVal / totalVal) * 100) : 0;

    if (mySellAlerts.length > 0) {
      return {
        tag: "持仓止盈提醒",
        headline: `你持有的 ${mySellAlerts.slice(0, 2).join("、")} 已触及卖出提醒价，建议先核对止盈计划，其余持仓继续按锚点持有。`,
        tone: "red" as const,
      };
    }

    if (myDropped5.length > 0) {
      return {
        tag: "持仓跌超5%",
        headline: `你持有的 ${myDropped5.slice(0, 3).join("、")} 今日大跌超 5%，按纪律先观望一天不急着抄底，等企稳再分批加仓。`,
        tone: "amber" as const,
      };
    }

    if (techPct >= 75 && defPct < 15) {
      const defHint = mktDefBuys.length > 0 ? `（如 ${mktDefBuys.slice(0, 2).map((x) => x.s.ticker).join("、")}）` : "（如 KO、JNJ、PG）";
      if (myStrongBuys.length > 0) {
        return {
          tag: "优先补防守",
          headline: `你的科技占比偏高（${techPct}%）；手里 ${myStrongBuys.slice(0, 2).join("、")} 虽到加仓价，更建议优先配 1 股防守股${defHint}平衡波动。`,
          tone: "amber" as const,
        };
      }
      return {
        tag: "科技仓位偏重",
        headline: `你的科技股占比达 ${techPct}%、防守股仅 ${defPct}%，下笔资金优先补防守股${defHint}，手里科技股耐心拿稳。`,
        tone: "amber" as const,
      };
    }

    if (myStrongBuys.length > 0) {
      return {
        tag: "持仓深度买点",
        headline: `你持有的 ${myStrongBuys.slice(0, 3).join("、")}（共 ${myStrongBuys.length} 只）已跌到深度加仓价，可按纪律每档小步加 1 股。`,
        tone: "green" as const,
      };
    }

    if (myBuys.length > 0) {
      return {
        tag: "持仓可低吸",
        headline: `你持有的 ${myBuys.slice(0, 3).join("、")} 已触及买入锚点，可按计划小步低吸，其余持仓继续耐心拿着。`,
        tone: "green" as const,
      };
    }

    if (portfolioStats.pnlPct >= 15) {
      return {
        tag: "盈利稳拿",
        headline: `你的 ${holdings.length} 只持仓整体浮盈 +${portfolioStats.pnlPct.toFixed(1)}%，目前均在买点上方，安心拿着不盲目追高。`,
        tone: "green" as const,
      };
    }

    if (mktStrong.length > 0) {
      const names = mktStrong.slice(0, 2).map((x) => x.s.ticker).join("、");
      return {
        tag: "持仓平稳",
        headline: `你的 ${holdings.length} 只持仓今日平稳（暂未到加仓价）；市场另有 ${names} 等 ${mktStrong.length} 只深度买点可关注。`,
        tone: "amber" as const,
      };
    }

    return {
      tag: "耐心持有",
      headline: dailyAdvice.headline || `你的 ${holdings.length} 只持仓运行平稳，不到锚点不追高，按纪律耐心等待。`,
      tone: "amber" as const,
    };
  }, [holdings, myQuotes, favorites, recGroups, portfolioStats.pnlPct, dailyAdvice.headline]);

  const renderStockCard = (s: LiveStockData) => {
    const ev = evaluateAnchors(s);
    const sent = computeSentiment(s);
    const pred = predictTodayMove(s, getSavedCalibrationMultiplier("personal_"), "us");
    const yPred = getYesterdayPredBadge(s, "personal_");
    return (
      <button
        key={s.ticker}
        type="button"
        onClick={() => openDetail(s)}
        className="w-full text-left rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3 transition-opacity hover:opacity-95 cursor-pointer"
        style={{ background: "var(--card)", border: "1px solid var(--border)" }}
      >
        <div className="min-w-0 flex items-center gap-3">
          <StockLogo ticker={s.ticker} size={30} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-sm">
              <StockTitle ticker={s.ticker} fallbackName={s.name} />
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold" style={verdictBadgeStyle(ev.verdict)}>
                {ev.verdictText}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium" style={sentimentBadgeStyle(sent.tone)}>
                {sent.label}
              </span>
              <span
                title={pred.formulaNote}
                className="px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums whitespace-nowrap shrink-0"
                style={{
                  background: `color-mix(in srgb, ${pred.up ? "var(--green)" : "var(--red)"} 13%, transparent)`,
                  color: pred.up ? "var(--green)" : "var(--red)",
                  border: `1px solid color-mix(in srgb, ${pred.up ? "var(--green)" : "var(--red)"} 32%, transparent)`,
                }}
              >
                今{pred.label}
              </span>
              {yPred && (
                <span
                  title={yPred.tooltip}
                  className="px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums whitespace-nowrap shrink-0"
                  style={{
                    background: `color-mix(in srgb, ${yPred.hit ? "var(--green)" : "var(--red)"} 10%, transparent)`,
                    color: yPred.hit ? "var(--green)" : "var(--red)",
                  }}
                >
                  {yPred.shortLabel}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="text-right shrink-0 tabular-nums">
          <div className="text-sm font-semibold px-1">
            <RollingPrice value={s.price} />
          </div>
          <div className="text-xs font-medium" style={{ color: s.dayChg >= 0 ? "var(--green)" : "var(--red)" }}>
            {fmtPct(s.dayChg)}
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="min-h-screen pb-20 sm:pb-8" data-hour={predHourKey}>
      <SplashScreen />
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

          <div className="flex items-center gap-1.5 shrink-0">
            <select
              aria-label="选择国家与币种"
              value={userProfile.region}
              onChange={(e) =>
                saveProfile({ ...userProfile, region: e.target.value as RegionCode })
              }
              className="text-xs px-2.5 py-1.5 rounded-full font-medium cursor-pointer outline-none"
              style={{ background: "var(--card)", border: "1px solid var(--border)", color: "var(--fg)" }}
            >
              {REGIONS.map((r) => (
                <option key={r.code} value={r.code} style={{ background: "#141414", color: "#fff" }}>
                  {r.flag} {r.symbol}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setSyncOpen(true)}
              className="px-2.5 py-1.5 rounded-full text-xs font-medium cursor-pointer whitespace-nowrap"
              style={{ background: "var(--card)", border: "1px solid var(--border)", color: "var(--fg)" }}
              title="多设备同步（手机 / PC / iPad）"
            >
              ☁️ 同步
            </button>
            <button
              type="button"
              onClick={() => setWizardOpen(true)}
              className="text-xs px-2.5 py-1.5 rounded-full font-medium cursor-pointer"
              style={{
                background: "color-mix(in srgb, var(--green) 14%, transparent)",
                color: "var(--green)",
              }}
            >
              🎯 测评
            </button>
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
                      activeRegion.useXueqiu
                        ? `https://xueqiu.com/S/${encodeURIComponent(detailStock.ticker.replace(".TO", ""))}`
                        : detailStock.googleFinanceUrl ||
                          `https://www.google.com/finance/quote/${encodeURIComponent(detailStock.ticker)}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-medium px-3 py-1 rounded-full"
                    style={{ background: "var(--card)", border: "1px solid var(--border)", color: "var(--fg)" }}
                  >
                    {activeRegion.useXueqiu ? "雪球行情 ↗" : "Google Finance 实时盘口 ↗"}
                  </a>
                </div>

                <WhyCard stock={detailStock} region={userProfile.region} />
                <div className="rounded-2xl p-4 sm:p-5" style={{ background: "var(--card)", border: "1px solid var(--border)" }}>
                  <StockChart ticker={detailStock.ticker} buyAnchorPrice={ev.buy1.price} />
                </div>

                <DeepBuyAnalyzer stock={detailStock} ev={ev} holdings={holdings} priceMap={Object.fromEntries(Object.entries(myQuotes).map(([k, v]) => [k, v.price]))} mode="us" />
                <SellPlanCard stock={detailStock} avgCost={h?.avgCost} mode="us" storagePrefix="personal_" />

                <div
                  className="relative rounded-2xl p-5 sm:p-7 space-y-6"
                  style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                >
                  <button
                    type="button"
                    onClick={() => toggleFavorite(detailStock.ticker)}
                    title={favorites.includes(detailStock.ticker) ? "取消收藏" : "收藏股票"}
                    className="absolute top-4 right-4 sm:top-6 sm:right-6 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer inline-flex items-center gap-1 transition-all"
                    style={
                      favorites.includes(detailStock.ticker)
                        ? {
                            background: "color-mix(in srgb, var(--amber) 20%, transparent)",
                            color: "var(--amber)",
                            border: "1px solid color-mix(in srgb, var(--amber) 45%, transparent)",
                          }
                        : {
                            background: "color-mix(in srgb, var(--fg) 6%, transparent)",
                            color: "var(--muted)",
                            border: "1px solid var(--border)",
                          }
                    }
                  >
                    <span className={favorites.includes(detailStock.ticker) ? "" : "opacity-55 grayscale"}>💰</span>
                    <span>{favorites.includes(detailStock.ticker) ? "已收藏" : "收藏"}</span>
                  </button>

                  <div className="flex flex-wrap items-start justify-between gap-4 pr-20 sm:pr-24">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2.5">
                        <StockLogo ticker={detailStock.ticker} size={36} />
                        <div>
                          <div className="flex items-center gap-2 text-base">
                            <StockTitle ticker={detailStock.ticker} fallbackName={detailStock.name} />
                            <span
                              className="px-2 py-0.5 rounded-full text-xs"
                              style={{ background: "color-mix(in srgb, var(--fg) 7%, transparent)", color: "var(--muted)" }}
                            >
                              {detailStock.horizon}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-baseline gap-2.5 pt-1 tabular-nums">
                        <span className="text-3xl sm:text-4xl font-semibold">
                          <RollingPrice value={detailStock.price} />
                        </span>
                        <span
                          className="text-sm font-medium"
                          style={{ color: detailStock.dayChg >= 0 ? "var(--green)" : "var(--red)" }}
                        >
                          {fmtPct(detailStock.dayChg)} {detailStock.marketSession || "今日"}
                        </span>
                        {(() => {
                          const dp = predictTodayMove(detailStock, getSavedCalibrationMultiplier("personal_"), "us");
                          return (
                            <span
                              title={dp.formulaNote}
                              className="px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums whitespace-nowrap"
                              style={{
                                background: `color-mix(in srgb, ${dp.up ? "var(--green)" : "var(--red)"} 14%, transparent)`,
                                color: dp.up ? "var(--green)" : "var(--red)",
                                border: `1px solid color-mix(in srgb, ${dp.up ? "var(--green)" : "var(--red)"} 34%, transparent)`,
                              }}
                            >
                              今日{dp.label}
                            </span>
                          );
                        })()}
                      </div>
                      {detailStock.extendedTime && (
                        <div className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                          24h 实时行情 · {detailStock.extendedTime}
                          {detailStock.regularClose ? ` · 常规收盘 ${fmtMoney(detailStock.regularClose)}` : ""}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col items-start sm:items-end gap-1.5">
                      <span className="text-xs" style={{ color: "var(--muted)" }}>
                        适合买吗 · 今日预测 · 趋势
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-4 py-2 rounded-full text-base font-semibold whitespace-nowrap" style={verdictBadgeStyle(ev.verdict)}>
                          {ev.verdictText}
                        </span>
                        {(() => {
                          const dp = predictTodayMove(detailStock, getSavedCalibrationMultiplier("personal_"), "us");
                          return (
                            <span
                              title={dp.formulaNote}
                              className="px-3.5 py-2 rounded-full text-sm font-semibold tabular-nums whitespace-nowrap"
                              style={{
                                background: `color-mix(in srgb, ${dp.up ? "var(--green)" : "var(--red)"} 15%, transparent)`,
                                color: dp.up ? "var(--green)" : "var(--red)",
                                border: `1px solid color-mix(in srgb, ${dp.up ? "var(--green)" : "var(--red)"} 38%, transparent)`,
                              }}
                            >
                              {dp.label}
                            </span>
                          );
                        })()}
                        <span className="px-4 py-2 rounded-full text-base font-semibold whitespace-nowrap" style={sentimentBadgeStyle(sent.tone)}>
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
                          我的持仓：{h.shares} 股 · 市值 {fmtMoney(h.shares * detailStock.price)} · 成本 {fmtMoney(h.avgCost)}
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
                        <div style={{ color: "var(--muted)" }}>
                          {detailLoading ? "正在加载过去 4 次财报记录..." : "暂无季度财报记录（如 ETF 或未公布）"}
                        </div>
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
                <DailyReviewCard stocks={marketStocks} favorites={favorites} allQuotes={myQuotes} onOpenStock={openDetail} onGoSearch={() => setTab("search")} mode="us" storagePrefix="personal_" />
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold">今日重要新闻与影响股票</h2>
                      <span className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                        行情每 6 秒（防卡顿） · 每小时整点重算预测{lastUpdated ? ` · ${lastUpdated}` : ""}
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
                      <button
                        type="button"
                        onClick={() => fetchMarket()}
                        disabled={newsRefreshing}
                        className="px-2.5 py-1 rounded-full font-medium cursor-pointer transition-opacity hover:opacity-90"
                        style={{
                          background: "color-mix(in srgb, var(--green) 14%, transparent)",
                          color: "var(--green)",
                          opacity: newsRefreshing ? 0.6 : 1,
                        }}
                      >
                        {newsRefreshing ? "刷新中..." : "↻ 刷新新闻"}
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
                              {item.sourceTag && (
                                <span
                                  className="px-2 py-0.5 rounded-full font-semibold"
                                  style={
                                    item.sourceType === "x"
                                      ? {
                                          background: "rgba(255,255,255,0.12)",
                                          border: "1px solid rgba(255,255,255,0.22)",
                                          color: "var(--fg)",
                                        }
                                      : item.sourceType === "major"
                                      ? {
                                          background: "rgba(59,130,246,0.16)",
                                          color: "#60a5fa",
                                        }
                                      : {
                                          background: "color-mix(in srgb, var(--fg) 8%, transparent)",
                                          color: "var(--muted)",
                                        }
                                  }
                                >
                                  {item.sourceTag}
                                </span>
                              )}
                              {item.publisher && <span style={{ color: "var(--muted)" }}>{item.publisher}</span>}
                              {item.time && <span style={{ color: "var(--muted)" }}>· {item.time}</span>}
                            </div>
                            <button
                              type="button"
                              onClick={() => setExpandedNewsIdx(expandedNewsIdx === i ? null : i)}
                              className="w-full text-left flex items-start justify-between gap-2 cursor-pointer"
                            >
                              <div className="text-sm font-medium leading-snug">{item.title}</div>
                              <span className="text-xs shrink-0 mt-0.5" style={{ color: "var(--muted)" }}>
                                {expandedNewsIdx === i ? "▴" : "▾"}
                              </span>
                            </button>
                            {((item.bullishTickers && item.bullishTickers.length > 0) ||
                              (item.bearishTickers && item.bearishTickers.length > 0)) && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                {item.bullishTickers?.map((tk) => (
                                  <button
                                    key={`bull-${tk}`}
                                    type="button"
                                    onClick={() => openDetail(tk)}
                                    className="px-2 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer transition-opacity hover:opacity-85"
                                    style={{
                                      background: "color-mix(in srgb, var(--green) 16%, transparent)",
                                      color: "var(--green)",
                                    }}
                                  >
                                    利好 {tk}
                                  </button>
                                ))}
                                {item.bearishTickers?.map((tk) => (
                                  <button
                                    key={`bear-${tk}`}
                                    type="button"
                                    onClick={() => openDetail(tk)}
                                    className="px-2 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer transition-opacity hover:opacity-85"
                                    style={{
                                      background: "color-mix(in srgb, var(--red) 15%, transparent)",
                                      color: "var(--red)",
                                    }}
                                  >
                                    利空 {tk}
                                  </button>
                                ))}
                              </div>
                            )}
                            {expandedNewsIdx === i && (
                              <div className="space-y-2 pt-1">
                                {item.originalTitle && item.originalTitle !== item.title && (
                                  <div className="text-xs leading-relaxed" style={{ color: "var(--muted)" }}>
                                    原文：{item.originalTitle}
                                  </div>
                                )}
                                {item.credibilityReason && (
                                  <div
                                    className="text-xs leading-relaxed"
                                    style={{ color: isFake ? "var(--red)" : "var(--muted)" }}
                                  >
                                    员工 B 鉴别：{item.credibilityReason}
                                  </div>
                                )}
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {item.link && (
                                    <a
                                      href={item.link}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="px-2.5 py-0.5 rounded-full text-xs underline"
                                      style={{ color: "var(--muted)" }}
                                    >
                                      阅读原文 ↗
                                    </a>
                                  )}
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
                            )}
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
                                <div className="min-w-0 flex items-center gap-2.5">
                                  <StockLogo ticker={s.ticker} size={28} />
                                  <div className="min-w-0 flex items-center gap-1.5 text-sm">
                                    <StockTitle ticker={s.ticker} fallbackName={s.name} />
                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0" style={verdictBadgeStyle(ev.verdict)}>
                                      {ev.verdictText}
                                    </span>
                                  </div>
                                </div>
                                <div className="text-right shrink-0 tabular-nums">
                                  <div className="text-sm font-semibold">
                                    <RollingPrice value={s.price} />
                                  </div>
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
                    <div className="space-y-1.5">
                      <div className="text-xs tabular-nums flex flex-wrap items-baseline gap-x-2 gap-y-0.5" style={{ color: "var(--muted)" }}>
                        <span>总成本</span>
                        <span className="font-semibold" style={{ color: "var(--fg)" }}>
                          US{fmtMoney(portfolioStats.totalCost)}
                        </span>
                        {activeRegion.currency !== "USD" && (
                          <span>
                            ≈ {activeRegion.symbol}{(portfolioStats.totalCost * activeFxRate).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {activeRegion.currency}
                          </span>
                        )}
                      </div>
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <div className="text-3xl font-semibold tracking-tight tabular-nums">
                          <RollingPrice value={portfolioStats.totalVal} />
                        </div>
                        <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>USD</span>
                      </div>
                      {activeRegion.currency !== "USD" && (
                        <div className="text-sm font-medium tabular-nums" style={{ color: "var(--muted)" }}>
                          ≈ <RollingPrice value={portfolioStats.totalVal * activeFxRate} prefix={activeRegion.symbol} />
                          <span className="text-xs ml-1.5 opacity-80">
                            （{activeRegion.currencyName} · 汇率 {activeFxRate.toFixed(4)}）
                          </span>
                        </div>
                      )}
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
                                onChange={(e) => { addPriceEditedRef.current = true; setAddPrice(e.target.value); }}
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
                      className="rounded-2xl overflow-hidden"
                      style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                    >
                      <button
                        type="button"
                        onClick={() => setShowAllocPanel((v) => !v)}
                        className="w-full px-5 py-4 flex items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold">持仓饼图与加仓建议</h3>
                          <span className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                            科技 {techPct.toFixed(0)}% · 防守 {defPct.toFixed(0)}%
                          </span>
                        </div>
                        <span className="text-xs" style={{ color: "var(--muted)" }}>
                          {showAllocPanel ? "收起 ▴" : "展开 ▾"}
                        </span>
                      </button>

                      {showAllocPanel && (
                        <div className="px-5 pb-5 space-y-5" style={{ borderTop: "1px solid var(--border)", paddingTop: "1rem" }}>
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
                      )}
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
                        <div className="min-w-0 flex items-center gap-3">
                          <StockLogo ticker={h.ticker} size={32} />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 text-sm">
                              {triggered && (
                                <span
                                  className="inline-flex items-center justify-center w-4 h-4 rounded-full text-xs font-bold shrink-0"
                                  style={{ background: "var(--red)", color: "#fff" }}
                                >
                                  !
                                </span>
                              )}
                              <StockTitle ticker={h.ticker} fallbackName={q?.name} />
                              {ev && (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium" style={verdictBadgeStyle(ev.verdict)}>
                                  {ev.verdictText}
                                </span>
                              )}
                              {triggered && (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium" style={sentimentBadgeStyle("bear")}>
                                  {al.type === "sell" ? "建议卖出" : "风险提醒"}
                                </span>
                              )}
                            </div>
                            <div className="text-xs mt-0.5 tabular-nums" style={{ color: "var(--muted)" }}>
                              {h.shares} 股 · 买 {ev ? fmtMoney(ev.buy1.price) : "—"} · 卖警 {al ? fmtMoney(al.target) : "—"}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <div className="text-sm font-semibold">
                            <RollingPrice value={val} />
                          </div>
                          <div className="text-[11px] mt-0.5 tabular-nums" style={{ color: "var(--muted)" }}>
                            成本 {fmtMoney(h.avgCost)} · 现价 {fmtMoney(price)}
                          </div>
                          <div className="text-xs font-medium mt-0.5" style={{ color: pnl >= 0 ? "var(--green)" : "var(--red)" }}>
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

            {/* TAB 3: 推荐 (两个清爽大入口：我的收藏 / 今天值得买的股票) */}
            {tab === "recommend" && (() => {
              const allFavItems = favorites.map((tk) => {
                const q = myQuotes[tk] || marketStocks.find((s) => s.ticker === tk) || null;
                const ev = q ? evaluateAnchors(q) : null;
                return { tk, q, ev };
              });
              const favStrong = allFavItems.filter((x) => x.ev?.verdict === "strong_buy");
              const favBuy = allFavItems.filter((x) => x.ev?.verdict === "buy");
              const favWait = allFavItems.filter((x) => !x.ev || x.ev.verdict === "wait");

              const favGroups: {
                key: "strong_buy" | "buy" | "wait";
                title: string;
                subtitle: string;
                items: typeof allFavItems;
              }[] = [
                { key: "strong_buy", title: "非常值得买", subtitle: "已跌至加仓锚点", items: favStrong },
                { key: "buy", title: "值得买", subtitle: "已触及买入价", items: favBuy },
                { key: "wait", title: "先等等", subtitle: "未到锚点或跌超5%", items: favWait },
              ];
              if (favSortOrder === "asc") favGroups.reverse();

              return (
                <section className="space-y-4">
                  {recView === "menu" && (
                    <>
                      <div
                        className="rounded-2xl p-5 sm:p-6 space-y-2.5"
                        style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs" style={{ color: "var(--muted)" }}>
                            今日专属判断（按你的持仓定制）
                          </span>
                          <span
                            className="px-2.5 py-0.5 rounded-full text-xs font-semibold shrink-0"
                            style={
                              personalizedAdvice.tone === "green"
                                ? { background: "color-mix(in srgb, var(--green) 16%, transparent)", color: "var(--green)" }
                                : personalizedAdvice.tone === "red"
                                ? { background: "color-mix(in srgb, var(--red) 16%, transparent)", color: "var(--red)" }
                                : { background: "color-mix(in srgb, var(--amber) 16%, transparent)", color: "var(--amber)" }
                            }
                          >
                            {personalizedAdvice.tag}
                          </span>
                        </div>
                        <p className="text-base sm:text-lg font-semibold tracking-tight leading-snug">
                          {personalizedAdvice.headline}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <button
                          type="button"
                          onClick={() => setRecView("favorites")}
                          className="text-left rounded-2xl p-5 sm:p-6 space-y-3 cursor-pointer transition-opacity hover:opacity-95"
                          style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-2xl">💰</span>
                            <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>进入 →</span>
                          </div>
                          <div>
                            <div className="text-base font-semibold">我的收藏</div>
                            <div className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                              共 {favorites.length} 只 · 非常值得买 {favStrong.length} · 值得买 {favBuy.length}
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setRecView("today")}
                          className="text-left rounded-2xl p-5 sm:p-6 space-y-3 cursor-pointer transition-opacity hover:opacity-95"
                          style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-2xl">🔥</span>
                            <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>进入 →</span>
                          </div>
                          <div>
                            <div className="text-base font-semibold">今天值得买的股票</div>
                            <div className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                              已到价 {recGroups.buys.length} 只 · 快到买点 {recGroups.near.length} 只
                            </div>
                          </div>
                        </button>
                      </div>
                    </>
                  )}

                  {recView === "favorites" && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setRecView("menu")}
                          className="text-xs font-medium cursor-pointer"
                          style={{ color: "var(--muted)" }}
                        >
                          ← 返回推荐
                        </button>
                        <button
                          type="button"
                          onClick={() => setFavSortOrder((o) => (o === "desc" ? "asc" : "desc"))}
                          className="px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer"
                          style={{ background: "var(--card)", border: "1px solid var(--border)", color: "var(--fg)" }}
                        >
                          {favSortOrder === "desc" ? "非常值得买优先 ↓" : "先等等优先 ↑"}
                        </button>
                      </div>

                      {favorites.length === 0 ? (
                        <div
                          className="rounded-2xl p-6 text-xs text-center"
                          style={{ background: "var(--card)", border: "1px solid var(--border)", color: "var(--muted)" }}
                        >
                          暂无收藏股票。点开任意股票右上角 💰 即可收藏。
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {favGroups.map((grp) => {
                            const isOpen = openFavGroups[grp.key];
                            return (
                              <div
                                key={grp.key}
                                className="rounded-2xl overflow-hidden"
                                style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                              >
                                <button
                                  type="button"
                                  onClick={() => setOpenFavGroups((prev) => ({ ...prev, [grp.key]: !prev[grp.key] }))}
                                  className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left cursor-pointer"
                                >
                                  <div className="flex items-center gap-2">
                                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold" style={verdictBadgeStyle(grp.key)}>
                                      {grp.title}
                                    </span>
                                    <span className="text-xs font-semibold tabular-nums">{grp.items.length} 只</span>
                                  </div>
                                  <span className="text-xs" style={{ color: "var(--muted)" }}>{isOpen ? "收起 ▴" : "展开 ▾"}</span>
                                </button>

                                {isOpen && (
                                  <div className="divide-y" style={{ borderTop: "1px solid var(--border)", borderColor: "var(--border)" }}>
                                    {grp.items.length === 0 ? (
                                      <div className="px-4 py-3.5 text-xs text-center" style={{ color: "var(--muted)" }}>
                                        当前没有「{grp.title}」的收藏标的
                                      </div>
                                    ) : (
                                      grp.items.map(({ tk, q }) => (
                                        <button
                                          key={`fav-${grp.key}-${tk}`}
                                          type="button"
                                          onClick={() => openDetail(q || tk)}
                                          className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 cursor-pointer"
                                          style={{ borderColor: "var(--border)" }}
                                        >
                                          <div className="min-w-0 flex items-center gap-2.5 text-sm">
                                            <StockLogo ticker={tk} size={28} />
                                            <StockTitle ticker={tk} fallbackName={q?.name} />
                                          </div>
                                          <div className="text-right shrink-0 tabular-nums flex items-baseline gap-2">
                                            {q ? (
                                              <>
                                                <span className="text-sm font-semibold">
                                                  <RollingPrice value={q.price} />
                                                </span>
                                                <span
                                                  className="text-xs font-medium w-14 text-right"
                                                  style={{ color: q.dayChg >= 0 ? "var(--green)" : "var(--red)" }}
                                                >
                                                  {fmtPct(q.dayChg)}
                                                </span>
                                              </>
                                            ) : (
                                              <span className="text-xs" style={{ color: "var(--muted)" }}>—</span>
                                            )}
                                          </div>
                                        </button>
                                      ))
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {recView === "today" && (
                    <div className="space-y-4">
                      <button
                        type="button"
                        onClick={() => setRecView("menu")}
                        className="text-xs font-medium cursor-pointer"
                        style={{ color: "var(--muted)" }}
                      >
                        ← 返回推荐
                      </button>

                      <div className="space-y-2.5">
                        <div className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
                          今日已到价（{recGroups.buys.length} 只）
                        </div>
                        {recGroups.buys.length > 0 ? (
                          <div className="space-y-2">{recGroups.buys.map((x) => renderStockCard(x.s))}</div>
                        ) : (
                          <div
                            className="rounded-2xl p-5 text-xs text-center"
                            style={{ background: "var(--card)", border: "1px solid var(--border)", color: "var(--muted)" }}
                          >
                            今日无到价标的，只需等待。
                          </div>
                        )}
                      </div>

                      {recGroups.near.length > 0 && (
                        <div className="space-y-2.5">
                          <div className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
                            快到买入价（差不到 5%）
                          </div>
                          <div className="space-y-2">{recGroups.near.map((x) => renderStockCard(x.s))}</div>
                        </div>
                      )}

                      {recGroups.dropped.length > 0 && (
                        <div className="space-y-2.5">
                          <div className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
                            今日跌超 5%（按规矩等一天）
                          </div>
                          <div className="space-y-2">{recGroups.dropped.map((x) => renderStockCard(x.s))}</div>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              );
            })()}

            {/* TAB 4: 名人 & 机构（两个大入口分别点进去，带头像与机构Logo） */}
            {tab === "gurus" && (() => {
              const people = GURUS.filter((x) => x.kind === "person");
              const insts = GURUS.filter((x) => x.kind === "institution");
              const pool = guruView === "institution" ? insts : people;
              const g = pool.find((x) => x.id === selectedGuruId) || pool[0];

              return (
                <section className="space-y-4">
                  {guruView === "menu" ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <button
                        type="button"
                        onClick={() => {
                          setGuruView("person");
                          if (people[0]) setSelectedGuruId(people[0].id);
                        }}
                        className="text-left rounded-2xl p-5 sm:p-6 space-y-4 cursor-pointer transition-opacity hover:opacity-95"
                        style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex -space-x-2">
                            {people.map((p) => (
                              <GuruAvatar key={p.id} id={p.id} name={p.name} size={34} />
                            ))}
                          </div>
                          <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>进入 →</span>
                        </div>
                        <div>
                          <div className="text-base font-semibold">名人投资者（{people.length} 位）</div>
                          <div className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                            比尔·阿克曼 · 木头姐 · 巴菲特 · 大空头
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setGuruView("institution");
                          if (insts[0]) setSelectedGuruId(insts[0].id);
                        }}
                        className="text-left rounded-2xl p-5 sm:p-6 space-y-4 cursor-pointer transition-opacity hover:opacity-95"
                        style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex -space-x-2">
                            {insts.slice(0, 4).map((ins) => (
                              <GuruAvatar key={ins.id} id={ins.id} name={ins.name} size={34} />
                            ))}
                          </div>
                          <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>进入 →</span>
                        </div>
                        <div>
                          <div className="text-base font-semibold">顶级机构（{insts.length} 家）</div>
                          <div className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                            贝莱德 · 先锋领航 · 挪威主权 · 摩根大通 · 高盛
                          </div>
                        </div>
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setGuruView("menu")}
                        className="text-xs font-medium cursor-pointer"
                        style={{ color: "var(--muted)" }}
                      >
                        ← 返回名人与机构
                      </button>

                      <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
                        {pool.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setSelectedGuruId(item.id)}
                            className="px-3 py-1.5 rounded-full font-medium whitespace-nowrap cursor-pointer inline-flex items-center gap-2 transition-colors"
                            style={
                              selectedGuruId === item.id
                                ? { background: "var(--fg)", color: "var(--bg)" }
                                : { background: "var(--card)", border: "1px solid var(--border)", color: "var(--muted)" }
                            }
                          >
                            <GuruAvatar id={item.id} name={item.name} size={22} />
                            <span>{item.name}</span>
                          </button>
                        ))}
                      </div>

                      {g && (
                        <div className="space-y-4">
                          <div
                            className="relative rounded-2xl overflow-hidden"
                            style={{
                              border: "1px solid var(--border)",
                              backgroundColor: "#0e0e0e",
                              backgroundImage: GURU_AVATARS[g.id]?.photo
                                ? `linear-gradient(180deg, rgba(10,10,10,0.34) 0%, rgba(10,10,10,0.78) 52%, rgba(10,10,10,0.95) 100%), url("${GURU_AVATARS[g.id].photo}")`
                                : undefined,
                              backgroundSize: "cover",
                              backgroundPosition: "center 22%",
                            }}
                          >
                            <div className="relative z-10 p-5 pt-16 sm:pt-20 space-y-3 text-white">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-3.5 min-w-0">
                                  <GuruAvatar id={g.id} name={g.name} size={48} />
                                  <div className="min-w-0">
                                    <div className="text-base font-semibold truncate text-white drop-shadow-sm">
                                      {g.name}
                                    </div>
                                    <div className="text-xs truncate text-white/80">
                                      {g.fund} · 规模 {g.aum} · {g.style}
                                    </div>
                                  </div>
                                </div>
                                {GURU_AVATARS[g.id]?.badge && (
                                  <span
                                    className="px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 backdrop-blur-md"
                                    style={{
                                      background: "rgba(34, 197, 94, 0.22)",
                                      border: "1px solid rgba(74, 222, 128, 0.45)",
                                      color: "#86efac",
                                    }}
                                  >
                                    {GURU_AVATARS[g.id].badge}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs leading-relaxed text-white/95">{g.bio}</p>
                              <p
                                className="text-xs leading-relaxed pt-2 text-white/75"
                                style={{ borderTop: "1px solid rgba(255,255,255,0.16)" }}
                              >
                                {g.summary}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 px-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              {GURU_AVATARS[g.id]?.badge && (
                                <span
                                  className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                                  style={{
                                    backgroundColor: "color-mix(in srgb, var(--green) 16%, transparent)",
                                    color: "var(--green)",
                                  }}
                                >
                                  {GURU_AVATARS[g.id].badge}
                                </span>
                              )}
                              <span className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
                                最新持仓 · 最近更新：{g.updatedAt}
                              </span>
                            </div>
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
                                  className="w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 cursor-pointer"
                                  style={{ borderColor: "var(--border)" }}
                                >
                                  <div className="min-w-0 flex items-center gap-2.5">
                                    <StockLogo ticker={m.ticker} size={30} />
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5 text-sm">
                                        <StockTitle ticker={m.ticker} fallbackName={q?.name} />
                                        <span className="px-2 py-0.5 rounded-full text-[11px] font-medium" style={guruActionStyle(m.action)}>
                                          {m.action}
                                        </span>
                                        {ev && (
                                          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium" style={verdictBadgeStyle(ev.verdict)}>
                                            {ev.verdictText}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0 tabular-nums">
                                    {q ? (
                                      <>
                                        <div className="text-sm font-semibold">
                                          <RollingPrice value={q.price} />
                                        </div>
                                        <div className="text-xs font-medium" style={{ color: q.dayChg >= 0 ? "var(--green)" : "var(--red)" }}>
                                          {fmtPct(q.dayChg)}
                                        </div>
                                      </>
                                    ) : (
                                      <span className="text-xs" style={{ color: "var(--muted)" }}>→</span>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </section>
              );
            })()}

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

      <SyncModal
        open={syncOpen}
        onClose={() => setSyncOpen(false)}
        bundle={buildSyncBundle()}
        onImport={applySyncBundle}
        syncKey={syncKey}
        onChangeSyncKey={(k) => {
          setSyncKey(k);
          try { localStorage.setItem("personal_ws_hq_sync_key_v1", k); } catch {}
        }}
        cloudStatus={cloudStatus}
        onPullNow={() => pullFromCloud()}
        onPushNow={() => pushToCloud()}
      />
      <OnboardingWizard
        open={wizardOpen}
        initialProfile={userProfile}
        fxRates={fxRates}
        marketStocks={marketStocks}
        onSkip={(reg) => {
          saveProfile({ ...userProfile, region: reg, completed: true });
          setWizardOpen(false);
        }}
        onComplete={({ profile, addFavorites, addHoldings }) => {
          saveProfile(profile);
          if (addFavorites.length > 0) {
            setFavorites((prev) => Array.from(new Set([...addFavorites, ...prev])));
          }
          if (addHoldings.length > 0) {
            setHoldings((prev) => {
              const next = [...prev];
              for (const item of addHoldings) {
                const idx = next.findIndex((h) => h.ticker === item.ticker);
                if (idx >= 0) {
                  const cur = next[idx];
                  const newSh = Math.round((cur.shares + item.shares) * 1000) / 1000;
                  const newCost = Math.round(((cur.shares * cur.avgCost + item.shares * item.avgCost) / newSh) * 100) / 100;
                  next[idx] = { ...cur, shares: newSh, avgCost: newCost };
                } else {
                  next.push({
                    ticker: item.ticker,
                    shares: item.shares,
                    avgCost: item.avgCost,
                    targetShares: Math.max(1, Math.ceil(item.shares * 2)),
                  });
                }
              }
              return next;
            });
          }
          setWizardOpen(false);
        }}
      />
    </div>
  );
}
