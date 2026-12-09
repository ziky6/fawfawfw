import type { LiveStockData } from "@/lib/anchors";

export interface UpcomingEvent {
  title: string;
  daysAway: number;
  dateStr: string;
  impact: "high" | "medium";
  note: string;
}

export interface UpcomingEventsResult {
  events: UpcomingEvent[];
  modifier: number; // Capped 0.88 - 1.12 so math formula stays primary
  hasImminentHighImpact: boolean;
  summary: string;
}

// Official scheduled FOMC rate decision dates (2nd day of meeting)
const FOMC_DATES = [
  "2025-01-29", "2025-03-19", "2025-05-07", "2025-06-18",
  "2025-07-30", "2025-09-17", "2025-10-29", "2025-12-10",
  "2026-01-28", "2026-03-18", "2026-04-29", "2026-06-17",
  "2026-07-29", "2026-09-16", "2026-10-28", "2026-12-09",
  "2027-01-27", "2027-03-17", "2027-04-28", "2027-06-16",
  "2027-07-28", "2027-09-15", "2027-10-27", "2027-12-08",
];

function fmtDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function nthWeekdayOfMonth(year: number, monthIdx: number, weekday: number, nth: number): Date {
  const first = new Date(year, monthIdx, 1);
  const offset = (weekday - first.getDay() + 7) % 7;
  return new Date(year, monthIdx, 1 + offset + (nth - 1) * 7);
}

function daysBetween(now: Date, target: Date): number {
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const b = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  return Math.round((b - a) / 86400000);
}

function parseIsoDay(s: string): Date | null {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/**
 * Computes deterministic, guaranteed upcoming calendar events within the next 7 days
 * (Earnings, FOMC, NFP, CPI window, OPEX / Quadruple Witching, Month-end Rebalance, CN PMI/delivery).
 * Modifies the mathematical prediction gently (capped 0.88x - 1.12x) without overriding math.
 */
export function getUpcomingDeterministicEvents(
  stock: LiveStockData,
  mode: "us" | "ashare" = "us",
  now: Date = new Date()
): UpcomingEventsResult {
  const events: UpcomingEvent[] = [];
  const y = now.getFullYear();
  const m = now.getMonth();

  // 1. Stock-specific Earnings Date (most direct deterministic catalyst)
  let earnDate: Date | null = null;
  if (stock.earningsTimestamp && stock.earningsTimestamp > 0) {
    const ms = stock.earningsTimestamp > 1e12 ? stock.earningsTimestamp : stock.earningsTimestamp * 1000;
    earnDate = new Date(ms);
  } else if (stock.nextEarningsDate) {
    earnDate = parseIsoDay(stock.nextEarningsDate);
  }
  if (earnDate) {
    const d = daysBetween(now, earnDate);
    if (d >= 0 && d <= 7) {
      events.push({
        title: d === 0 ? "今日个股财报发布" : `个股财报倒计时 ${d} 天`,
        daysAway: d,
        dateStr: fmtDate(earnDate),
        impact: "high",
        note: "财报落地必然放大波动，预测幅度已纳入财报前预期微调",
      });
    }
  } else if (stock.preEarnings) {
    events.push({
      title: "临近个股财报窗口",
      daysAway: 3,
      dateStr: "近期",
      impact: "high",
      note: "财报窗口期资金博弈加剧，避免单边满仓押注",
    });
  }

  // Helper to check both current month and next month for monthly recurring calendar events
  const checkMonths = [
    { yr: y, mo: m },
    { yr: m === 11 ? y + 1 : y, mo: (m + 1) % 12 },
  ];

  if (mode === "us") {
    // 2. Official FOMC Rate Decision
    for (const ds of FOMC_DATES) {
      const fd = parseIsoDay(ds);
      if (!fd) continue;
      const diff = daysBetween(now, fd);
      if (diff >= 0 && diff <= 7) {
        events.push({
          title: diff === 0 ? "今日美联储 FOMC 利率决议" : `美联储 FOMC 议息（${diff} 天后）`,
          daysAway: diff,
          dateStr: ds,
          impact: "high",
          note: "宏观利率节点前夕大盘多趋谨慎，成长股波动加剧",
        });
      }
    }

    for (const { yr, mo } of checkMonths) {
      // 3. US Non-Farm Payrolls (First Friday of month)
      const nfp = nthWeekdayOfMonth(yr, mo, 5, 1);
      const dNfp = daysBetween(now, nfp);
      if (dNfp >= 0 && dNfp <= 6) {
        events.push({
          title: dNfp === 0 ? "今日美国非农就业数据 (NFP)" : `美国非农就业日（${dNfp} 天后）`,
          daysAway: dNfp,
          dateStr: fmtDate(nfp),
          impact: "high",
          note: "每月首个周五美东 08:30 必公布，直接影响美债收益率与科技股",
        });
      }

      // 4. US CPI Inflation Window (~12th of month, weekday)
      let cpi = new Date(yr, mo, 12);
      if (cpi.getDay() === 0) cpi = new Date(yr, mo, 13);
      else if (cpi.getDay() === 6) cpi = new Date(yr, mo, 14);
      const dCpi = daysBetween(now, cpi);
      if (dCpi >= 0 && dCpi <= 5) {
        events.push({
          title: dCpi === 0 ? "美国 CPI 通胀窗口日" : `美国 CPI 通胀窗口（约 ${dCpi} 天后）`,
          daysAway: dCpi,
          dateStr: fmtDate(cpi),
          impact: "medium",
          note: "月中旬通胀数据落地前市场往往观望收敛",
        });
      }

      // 5. Options Expiration / Quadruple Witching (3rd Friday)
      const opex = nthWeekdayOfMonth(yr, mo, 5, 3);
      const dOpex = daysBetween(now, opex);
      const isQuad = mo === 2 || mo === 5 || mo === 8 || mo === 11;
      if (dOpex >= 0 && dOpex <= 5) {
        events.push({
          title: isQuad
            ? `美股四巫日交割（${dOpex === 0 ? "今日" : `${dOpex} 天后`}）`
            : `月度期权到期日 OPEX（${dOpex === 0 ? "今日" : `${dOpex} 天后`}）`,
          daysAway: dOpex,
          dateStr: fmtDate(opex),
          impact: isQuad ? "high" : "medium",
          note: isQuad ? "季末股指/期权四重交割，尾盘成交量与振幅显著放大" : "月度期权交割日，权重股易出现锚定或异动",
        });
      }

      // 6. Month-end / Quarter-end Institutional Rebalance
      const lastDay = new Date(yr, mo + 1, 0);
      const dEnd = daysBetween(now, lastDay);
      const isQuarter = mo === 2 || mo === 5 || mo === 8 || mo === 11;
      if (dEnd >= 0 && dEnd <= 3) {
        events.push({
          title: isQuarter ? "季末机构调仓结算窗口" : "月末机构再平衡窗口",
          daysAway: dEnd,
          dateStr: fmtDate(lastDay),
          impact: "medium",
          note: "养老金与指数基金月末再平衡可能带来短线资金流变化",
        });
      }
    }
  } else {
    // A-share deterministic macro & market calendar
    for (const { yr, mo } of checkMonths) {
      // 1. Official China PMI (Last day of month)
      const pmi = new Date(yr, mo + 1, 0);
      const dPmi = daysBetween(now, pmi);
      if (dPmi >= 0 && dPmi <= 5) {
        events.push({
          title: dPmi === 0 ? "今日官方制造业 PMI 公布" : `官方 PMI 数据公布（${dPmi} 天后）`,
          daysAway: dPmi,
          dateStr: fmtDate(pmi),
          impact: "high",
          note: "每月末统计局必发布，直接影响顺周期蓝筹与大盘情绪",
        });
      }

      // 2. China Stock Index Futures Delivery (3rd Friday)
      const fut = nthWeekdayOfMonth(yr, mo, 5, 3);
      const dFut = daysBetween(now, fut);
      if (dFut >= 0 && dFut <= 5) {
        events.push({
          title: dFut === 0 ? "今日 A 股股指期货交割日" : `A 股股指期货交割日（${dFut} 天后）`,
          daysAway: dFut,
          dateStr: fmtDate(fut),
          impact: "medium",
          note: "每月第三个周五交割，沪深300权重股盘中波动易放大",
        });
      }

      // 3. China CPI / Social Financing Window (~10th)
      const cpiCn = new Date(yr, mo, 10);
      const dCpi = daysBetween(now, cpiCn);
      if (dCpi >= 0 && dCpi <= 4) {
        events.push({
          title: `国内社融与 CPI 数据窗口（约 ${dCpi === 0 ? "今日" : `${dCpi} 天后`}）`,
          daysAway: dCpi,
          dateStr: fmtDate(cpiCn),
          impact: "medium",
          note: "中旬金融与通胀数据落地，金融/消费板块敏感度高",
        });
      }
    }
  }

  // Deduplicate by title & sort nearest first
  const seen = new Set<string>();
  const unique = events
    .filter((e) => {
      if (seen.has(e.title)) return false;
      seen.add(e.title);
      return true;
    })
    .sort((a, b) => a.daysAway - b.daysAway)
    .slice(0, 3);

  // Gentle mathematical modifier (strictly capped 0.88 - 1.12)
  let modifier = 1.0;
  let hasImminentHighImpact = false;
  for (const ev of unique) {
    if (ev.impact === "high" && ev.daysAway <= 2) {
      hasImminentHighImpact = true;
      if (ev.title.includes("财报")) {
        // Earnings within 48h slightly expands expected range
        modifier *= 1.08;
      } else {
        // Macro high-impact event (FOMC/NFP/PMI) slightly dampens reckless directional calls
        modifier *= stock.category === "defensive" ? 0.98 : 0.92;
      }
    } else if (ev.impact === "medium" && ev.daysAway <= 2) {
      modifier *= 0.96;
    }
  }
  modifier = Math.max(0.88, Math.min(1.12, Math.round(modifier * 100) / 100));

  const summary =
    unique.length > 0
      ? `未来 7 天必然事件：${unique.map((e) => e.title).join(" · ")}（事件微调系数 ${modifier.toFixed(2)}x）`
      : "未来 7 天无重大必然日程，完全以数学量化公式主导测算";

  return { events: unique, modifier, hasImminentHighImpact, summary };
}
