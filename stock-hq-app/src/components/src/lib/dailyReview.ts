import { computeSentiment, type LiveStockData } from "@/lib/anchors";
import { getUpcomingDeterministicEvents } from "@/lib/upcomingEvents";

export type SentimentLabel = "看涨" | "震荡" | "看跌";
export type ShiftDir = "positive" | "negative" | "none";

export interface AdaptiveModelParams {
  bullMagScale: number; // 0.75 - 1.20 (gentle, stability-first)
  bearMagScale: number; // 0.75 - 1.20
  learnedDays: number;
  lastLearnedCycle: string;
  diagnosisLogs: string[];
}

export interface LockedChangeEntry {
  ticker: string;
  name: string;
  fromSentiment: SentimentLabel;
  toSentiment: SentimentLabel;
  shiftDir: ShiftDir;
  triggerPrice: number;
  predictedPct: number;
  lockedAt: string; // HH:MM when this change was genuinely detected & locked
}

export interface BaselineEntry {
  ticker: string;
  sentiment: SentimentLabel;
  price: number;
}

export interface RealCycleRecord {
  cycleId: string; // YYYY-MM-DD of the 09:30 open cycle
  baseline: Record<string, BaselineEntry>;
  changes: LockedChangeEntry[]; // append-only, never mutated once locked!
}

export interface SettledReviewItem {
  ticker: string;
  name: string;
  fromSentiment: SentimentLabel;
  toSentiment: SentimentLabel;
  shiftDir: ShiftDir;
  shiftTag: "积极" | "消极";
  transitionLabel: string;
  triggerPrice: number;
  currPrice: number;
  predictedPct: number;
  actualChgPct: number;
  lockedAt: string;
  hit: boolean;
  hitNote: string;
}

export interface DailyReviewReport {
  cycleId: string;
  prevCycleId: string | null;
  cycleWindowLabel: string;
  hasRealYesterday: boolean;
  // Left half: Yesterday's 100% real locked record
  totalChanged: number;
  hits: number;
  misses: number;
  accuracyPct: number;
  posTotal: number;
  posHits: number;
  posWinRate: number | null;
  negTotal: number;
  negHits: number;
  negWinRate: number | null;
  settledItems: SettledReviewItem[];
  positiveShifts: SettledReviewItem[];
  negativeShifts: SettledReviewItem[];
  // Right half: Today's incremental live changes (append-only as they genuinely occur)
  todayChanges: LockedChangeEntry[];
  todayTrackedCount: number;
  params: AdaptiveModelParams;
}

const CYCLES_KEY = "ws_hq_real_cycles_v4";
const PARAMS_KEY = "ws_hq_stable_params_v4";

const DEFAULT_PARAMS: AdaptiveModelParams = {
  bullMagScale: 1.0,
  bearMagScale: 1.0,
  learnedDays: 0,
  lastLearnedCycle: "",
  diagnosisLogs: ["系统处于稳健初始状态，所有记录锁定后不可篡改，仅基于真实结算结果温和微调。"],
};

export function sentimentRank(s: SentimentLabel): number {
  return s === "看涨" ? 1 : s === "看跌" ? -1 : 0;
}

export function normalizeSentiment(label: string): SentimentLabel {
  if (label.includes("看涨")) return "看涨";
  if (label.includes("看跌")) return "看跌";
  return "震荡";
}

export function getOpenCycleId(mode: "us" | "ashare" = "us", offsetDays = 0): string {
  const tz = mode === "ashare" ? "Asia/Shanghai" : "America/New_York";
  try {
    const now = new Date(Date.now() + offsetDays * 86400 * 1000);
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
    const hh = parseInt(parts.hour || "10", 10);
    const mm = parseInt(parts.minute || "0", 10);
    if (hh < 9 || (hh === 9 && mm < 30)) {
      const prev = new Date(now.getTime() - 86400 * 1000);
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: tz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(prev);
    }
    return `${parts.year}-${parts.month}-${parts.day}`;
  } catch {
    const d = new Date(Date.now() + offsetDays * 86400 * 1000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
}

function nowHHMM(): string {
  return new Date().toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

const PARAMS_MEM = new Map<string, AdaptiveModelParams>();
const CYCLES_MEM = new Map<string, { ts: number; data: RealCycleRecord[] }>();

function readCyclesFast(storagePrefix: string): RealCycleRecord[] {
  const key = `${storagePrefix}${CYCLES_KEY}`;
  const hit = CYCLES_MEM.get(key);
  if (hit && Date.now() - hit.ts < 30000) return hit.data;
  try {
    const raw = localStorage.getItem(key);
    const data: RealCycleRecord[] = raw ? JSON.parse(raw) : [];
    CYCLES_MEM.set(key, { ts: Date.now(), data });
    return data;
  } catch {
    return [];
  }
}

function writeCyclesFast(storagePrefix: string, data: RealCycleRecord[]) {
  const key = `${storagePrefix}${CYCLES_KEY}`;
  CYCLES_MEM.set(key, { ts: Date.now(), data });
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {}
}

export function loadAdaptiveParams(storagePrefix = ""): AdaptiveModelParams {
  const key = `${storagePrefix}${PARAMS_KEY}`;
  const hit = PARAMS_MEM.get(key);
  if (hit) return hit;
  try {
    const raw = localStorage.getItem(key);
    const val = raw ? { ...DEFAULT_PARAMS, ...JSON.parse(raw) } : { ...DEFAULT_PARAMS };
    PARAMS_MEM.set(key, val);
    return val;
  } catch {
    return { ...DEFAULT_PARAMS };
  }
}

export function getSavedCalibrationMultiplier(storagePrefix = ""): number {
  const p = loadAdaptiveParams(storagePrefix);
  return Number(((p.bullMagScale + p.bearMagScale) / 2).toFixed(2));
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.round(v * 100) / 100));
}

export function predictOpenCycleMove(
  s: LiveStockData,
  dir: ShiftDir,
  params: AdaptiveModelParams,
  mode: "us" | "ashare" = "us"
): number {
  const px = Math.max(0.01, s.price);
  const range = Math.max(0.01, (s.high52 || px * 1.2) - (s.low52 || px * 0.8));
  const vol = Math.max(0.5, Math.min(3.4, ((range / px) * 100) / 18));

  let baseMag = vol * 0.42;
  if (s.ma50 && s.ma50 > 0) {
    baseMag += Math.min(0.6, Math.abs((px - s.ma50) / s.ma50) * 2.5);
  }

  const evMod = getUpcomingDeterministicEvents(s, mode).modifier;
  if (dir === "positive") {
    return Math.round(Math.max(0.4, Math.min(4.2, baseMag * params.bullMagScale * evMod)) * 10) / 10;
  }
  if (dir === "negative") {
    return -Math.round(Math.max(0.4, Math.min(4.2, baseMag * params.bearMagScale * evMod)) * 10) / 10;
  }
  return 0;
}

export function judgeShiftPrediction(
  shiftDir: ShiftDir,
  predictedPct: number,
  actualChgPct: number
): { hit: boolean; note: string } {
  if (shiftDir === "positive") {
    if (actualChgPct <= 0) return { hit: false, note: "转积极却下跌（算错）" };
    if (actualChgPct >= predictedPct - 0.5) {
      return {
        hit: true,
        note: actualChgPct > predictedPct + 0.5 ? "转积极且涨超预测（算对）" : "转积极且在 ±0.5% 命中（算对）",
      };
    }
    return { hit: false, note: "涨了但低于预测 -0.5%（算错）" };
  }
  if (shiftDir === "negative") {
    if (actualChgPct >= 0) return { hit: false, note: "转消极却上涨（算错）" };
    if (actualChgPct <= predictedPct + 0.5) {
      return {
        hit: true,
        note: actualChgPct < predictedPct - 0.5 ? "转消极且跌超预测（算对）" : "转消极且在 ±0.5% 命中（算对）",
      };
    }
    return { hit: false, note: "跌了但幅度不足预测 +0.5%（算错）" };
  }
  return { hit: true, note: "维持原状态" };
}

/**
 * Stability-first gentle auto-learning (max ±0.03 per real settled cycle, never chasing fake win rates).
 */
function runStableAutoLearning(
  settled: SettledReviewItem[],
  settledCycleId: string,
  storagePrefix: string
): AdaptiveModelParams {
  const cur = loadAdaptiveParams(storagePrefix);
  if (settled.length === 0) return cur;

  const pos = settled.filter((i) => i.shiftDir === "positive");
  const neg = settled.filter((i) => i.shiftDir === "negative");
  const posHits = pos.filter((i) => i.hit).length;
  const negHits = neg.filter((i) => i.hit).length;

  const next = { ...cur };
  const logs: string[] = [];

  if (pos.length > 0) {
    const pRate = Math.round((posHits / pos.length) * 100);
    const posUnder = pos.filter((i) => i.actualChgPct > 0 && !i.hit).length;
    if (posUnder > 0) {
      next.bullMagScale = clamp(cur.bullMagScale - 0.03, 0.75, 1.2);
      logs.push(`多头转强胜率 ${pRate}%（${posUnder} 只涨幅低于预测）→ 温和微调多头系数至 ${next.bullMagScale.toFixed(2)}x`);
    } else {
      logs.push(`多头转强胜率 ${pRate}%（${posHits}/${pos.length}）→ 保持稳健系数 ${next.bullMagScale.toFixed(2)}x`);
    }
  }
  if (neg.length > 0) {
    const nRate = Math.round((negHits / neg.length) * 100);
    const negUnder = neg.filter((i) => i.actualChgPct < 0 && !i.hit).length;
    if (negUnder > 0) {
      next.bearMagScale = clamp(cur.bearMagScale - 0.03, 0.75, 1.2);
      logs.push(`空头转弱胜率 ${nRate}%（${negUnder} 只跌幅不足预测）→ 温和微调空头系数至 ${next.bearMagScale.toFixed(2)}x`);
    } else {
      logs.push(`空头转弱胜率 ${nRate}%（${negHits}/${neg.length}）→ 保持稳健系数 ${next.bearMagScale.toFixed(2)}x`);
    }
  }
  logs.push("🔒 所有记录均为真实锁定数据，绝不篡改历史，以长期稳定为第一目标。");

  if (cur.lastLearnedCycle !== settledCycleId) {
    next.learnedDays = cur.learnedDays + 1;
    next.lastLearnedCycle = settledCycleId;
    next.diagnosisLogs = logs;
    try {
      PARAMS_MEM.set(`${storagePrefix}${PARAMS_KEY}`, next); localStorage.setItem(`${storagePrefix}${PARAMS_KEY}`, JSON.stringify(next));
    } catch {}
    return next;
  }
  return { ...cur, diagnosisLogs: logs };
}

export function getYesterdayPredBadge(
  s: LiveStockData,
  storagePrefix = "",
  mode: "us" | "ashare" = "us"
): {
  changed: boolean;
  shiftDir: ShiftDir;
  transitionLabel: string;
  prevPredPct: number;
  actualChgPct: number;
  hit: boolean;
  shortLabel: string;
  tooltip: string;
} | null {
  const cycleId = getOpenCycleId(mode, 0);
  try {
    const cycles = readCyclesFast(storagePrefix);
    if (!cycles.length) return null;
    const prev = cycles.filter((c) => c.cycleId < cycleId).sort((a, b) => b.cycleId.localeCompare(a.cycleId))[0];
    if (!prev) return null;
    const entry = prev.changes.find((c) => c.ticker === s.ticker);
    if (!entry) return null;
    const actualChgPct =
      entry.triggerPrice > 0 ? ((s.price - entry.triggerPrice) / entry.triggerPrice) * 100 : s.dayChg || 0;
    const { hit, note } = judgeShiftPrediction(entry.shiftDir, entry.predictedPct, actualChgPct);
    const pSign = entry.predictedPct >= 0 ? "+" : "";
    const aSign = actualChgPct >= 0 ? "+" : "";
    const tLbl = `${entry.fromSentiment}→${entry.toSentiment}`;
    return {
      changed: true,
      shiftDir: entry.shiftDir,
      transitionLabel: tLbl,
      prevPredPct: entry.predictedPct,
      actualChgPct,
      hit,
      shortLabel: `昨${tLbl} ${pSign}${entry.predictedPct.toFixed(1)}% ${hit ? "✓" : "✕"}`,
      tooltip: `真实记录（${prev.cycleId} ${entry.lockedAt} 锁定）：预测 ${pSign}${entry.predictedPct.toFixed(1)}% → 实际 ${aSign}${actualChgPct.toFixed(2)}% · ${note}`,
    };
  } catch {
    return null;
  }
}

export function computeDailyReview(
  stocks: LiveStockData[],
  storagePrefix = "",
  mode: "us" | "ashare" = "us"
): DailyReviewReport | null {
  if (!stocks || stocks.length === 0) return null;

  const key = `${storagePrefix}${CYCLES_KEY}`;
  const cycleId = getOpenCycleId(mode, 0);
  const params = loadAdaptiveParams(storagePrefix);

  let cycles: RealCycleRecord[] = readCyclesFast(storagePrefix);

  // Find latest strictly previous real cycle
  const prevCycle =
    cycles.filter((c) => c.cycleId < cycleId).sort((a, b) => b.cycleId.localeCompare(a.cycleId))[0] || null;

  // Find or create today's cycle record
  let todayCycle = cycles.find((c) => c.cycleId === cycleId);
  let dirty = false;

  if (!todayCycle) {
    const baseline: Record<string, BaselineEntry> = {};
    for (const s of stocks) {
      // Seed baseline from previous cycle's latest sentiment if available, else current opening sentiment
      const prevBase = prevCycle?.baseline?.[s.ticker];
      const prevChanged = prevCycle?.changes?.find((x) => x.ticker === s.ticker);
      const openingSent = prevChanged
        ? prevChanged.toSentiment
        : prevBase
        ? prevBase.sentiment
        : normalizeSentiment(computeSentiment(s, mode).label);
      baseline[s.ticker] = {
        ticker: s.ticker,
        sentiment: openingSent,
        price: s.price,
      };
    }
    todayCycle = { cycleId, baseline, changes: [] };
    cycles = [...cycles.filter((c) => c.cycleId !== cycleId), todayCycle]
      .sort((a, b) => b.cycleId.localeCompare(a.cycleId))
      .slice(0, 14);
    dirty = true;
  }

  // Incrementally check for genuine sentiment changes today (append-only, NEVER mutate locked entries!)
  const alreadyLogged = new Set(todayCycle.changes.map((c) => c.ticker));
  for (const s of stocks) {
    const currSent = normalizeSentiment(computeSentiment(s, mode).label);
    if (!todayCycle.baseline[s.ticker]) {
      // Newly favorited stock during the day: record its initial baseline without forcing a fake change
      todayCycle.baseline[s.ticker] = { ticker: s.ticker, sentiment: currSent, price: s.price };
      dirty = true;
      continue;
    }
    if (alreadyLogged.has(s.ticker)) continue;
    const baseSent = todayCycle.baseline[s.ticker].sentiment;
    const diff = sentimentRank(currSent) - sentimentRank(baseSent);
    if (diff !== 0) {
      const shiftDir: ShiftDir = diff > 0 ? "positive" : "negative";
      todayCycle.changes.push({
        ticker: s.ticker,
        name: s.name,
        fromSentiment: baseSent,
        toSentiment: currSent,
        shiftDir,
        triggerPrice: s.price,
        predictedPct: predictOpenCycleMove(s, shiftDir, params, mode),
        lockedAt: nowHHMM(),
      });
      alreadyLogged.add(s.ticker);
      dirty = true;
    }
  }

  if (dirty) {
    writeCyclesFast(storagePrefix, cycles);
  }

  // Settle ONLY real locked changes from previous cycle (zero fabrication!)
  const priceByTicker = new Map(stocks.map((s) => [s.ticker, s]));
  const settledItems: SettledReviewItem[] = prevCycle
    ? prevCycle.changes
        .map((c) => {
          const live = priceByTicker.get(c.ticker);
          if (!live) return null;
          const actualChgPct =
            c.triggerPrice > 0 ? ((live.price - c.triggerPrice) / c.triggerPrice) * 100 : live.dayChg || 0;
          const { hit, note } = judgeShiftPrediction(c.shiftDir, c.predictedPct, actualChgPct);
          return {
            ticker: c.ticker,
            name: c.name,
            fromSentiment: c.fromSentiment,
            toSentiment: c.toSentiment,
            shiftDir: c.shiftDir,
            shiftTag: c.shiftDir === "positive" ? ("积极" as const) : ("消极" as const),
            transitionLabel: `${c.fromSentiment} → ${c.toSentiment}`,
            triggerPrice: c.triggerPrice,
            currPrice: live.price,
            predictedPct: c.predictedPct,
            actualChgPct,
            lockedAt: c.lockedAt,
            hit,
            hitNote: note,
          };
        })
        .filter((x): x is SettledReviewItem => Boolean(x))
    : [];

  const hasRealYesterday = Boolean(prevCycle);
  const totalChanged = settledItems.length;
  const hits = settledItems.filter((i) => i.hit).length;
  const misses = totalChanged - hits;
  const accuracyPct = totalChanged > 0 ? Math.round((hits / totalChanged) * 100) : 0;

  const positiveShifts = settledItems.filter((i) => i.shiftDir === "positive");
  const negativeShifts = settledItems.filter((i) => i.shiftDir === "negative");
  const posHits = positiveShifts.filter((i) => i.hit).length;
  const negHits = negativeShifts.filter((i) => i.hit).length;

  const updatedParams =
    hasRealYesterday && prevCycle && settledItems.length > 0
      ? runStableAutoLearning(settledItems, prevCycle.cycleId, storagePrefix)
      : params;

  return {
    cycleId,
    prevCycleId: prevCycle?.cycleId || null,
    cycleWindowLabel: mode === "ashare" ? "北京 09:30 开盘 → 次日 09:30" : "美东 09:30 开盘 → 次日 09:30",
    hasRealYesterday,
    totalChanged,
    hits,
    misses,
    accuracyPct,
    posTotal: positiveShifts.length,
    posHits,
    posWinRate: positiveShifts.length > 0 ? Math.round((posHits / positiveShifts.length) * 100) : null,
    negTotal: negativeShifts.length,
    negHits,
    negWinRate: negativeShifts.length > 0 ? Math.round((negHits / negativeShifts.length) * 100) : null,
    settledItems,
    positiveShifts,
    negativeShifts,
    todayChanges: todayCycle.changes,
    todayTrackedCount: stocks.length,
    params: updatedParams,
  };
}
