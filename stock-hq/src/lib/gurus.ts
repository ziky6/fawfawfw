export interface GuruMove {
  ticker: string;
  action: "新进" | "加仓" | "重仓" | "减持" | "清仓" | "做空";
  weight?: string;
  note: string;
}

export interface GuruProfile {
  id: string;
  name: string;
  fund: string;
  handle: string;
  aum: string;
  updatedAt: string;
  style: string;
  summary: string;
  moves: GuruMove[];
}

export const GURUS: GuruProfile[] = [
  {
    id: "ackman",
    name: "比尔·阿克曼",
    fund: "Pershing Square",
    handle: "@BillAckman",
    aum: "$30.8B",
    updatedAt: "2026-11-16 (Q3 13F)",
    style: "高度集中 · 优质垄断现金牛",
    summary: "核心仓位押注 UBER、AMZN、MSFT、META，新进 ICE 与 ALC，加仓 NFLX +17.8%，清仓 HTZ。",
    moves: [
      { ticker: "UBER", action: "重仓", weight: "7.6%", note: "第一大外部重仓，看好自动驾驶生态估值修复" },
      { ticker: "AMZN", action: "重仓", weight: "6.9%", note: "AWS 与零售利润率持续改善" },
      { ticker: "MSFT", action: "重仓", weight: "6.8%", note: "正股减 34.5% 但换为约 200 万股实值看涨期权" },
      { ticker: "META", action: "重仓", weight: "6.7%", note: "AI 广告变现核心持仓" },
      { ticker: "NFLX", action: "加仓", note: "Q3 增持 +17.8%" },
      { ticker: "ICE", action: "新进", note: "新建仓洲际交易所（金融基础设施）" },
      { ticker: "V", action: "减持", note: "小幅减持约 12% 锁定利润" },
    ],
  },
  {
    id: "wood",
    name: "木头姐 (Cathie Wood)",
    fund: "ARK Invest",
    handle: "@CathieDWood",
    aum: "$11.2B",
    updatedAt: "2026-12-07 (每日披露)",
    style: "高弹性 · 颠覆式科技与加密",
    summary: "12 月初加仓 COIN、ARKB、CRCL 等加密金融基建并小买 GOOG；减持 PLTR、NET、CRWD、NVDA，清仓比亚迪。",
    moves: [
      { ticker: "TSLA", action: "重仓", weight: "10.2%", note: "ARK 第一大重仓，近期小幅换仓至 SpaceX" },
      { ticker: "COIN", action: "加仓", note: "12 月 3 日买入 13.4 万股，押注加密基础设施" },
      { ticker: "GOOG", action: "加仓", note: "12 月 1 日逢低增持 Alphabet" },
      { ticker: "CRSP", action: "重仓", weight: "3.4%", note: "基因编辑核心持仓" },
      { ticker: "PLTR", action: "减持", weight: "3.4%", note: "12 月初连续兑现 AI 软件浮盈" },
      { ticker: "NET", action: "减持", note: "减仓云安全板块" },
      { ticker: "NVDA", action: "减持", note: "听证会前小幅减仓避险" },
    ],
  },
  {
    id: "berkshire",
    name: "伯克希尔 (巴菲特 / 阿贝尔)",
    fund: "Berkshire Hathaway",
    handle: "BRK.B",
    aum: "$304.2B",
    updatedAt: "2026-11-16 (Q3 13F)",
    style: "护城河价值 · 长期压舱石",
    summary: "前五大重仓（AAPL、AXP、KO、GOOGL、BAC）占约 72%；Q3 新建仓 BSP，增持 DAL。",
    moves: [
      { ticker: "AAPL", action: "重仓", weight: "24.9%", note: "第一大重仓（约 $75.9B），核心压舱石" },
      { ticker: "AXP", action: "重仓", weight: "15.2%", note: "美国运通长期不动" },
      { ticker: "KO", action: "重仓", weight: "11.3%", note: "可口可乐永久股息持仓" },
      { ticker: "GOOG", action: "重仓", note: "2026 年成为前五大重仓之一（与您同持）" },
      { ticker: "BAC", action: "减持", note: "继续温和压缩银行仓位" },
      { ticker: "DAL", action: "加仓", note: "Q3 增持达美航空" },
    ],
  },
  {
    id: "burry",
    name: "迈克尔·伯里 (大空头)",
    fund: "Scion Asset Management",
    handle: "@michaeljburry",
    aum: "逆向对冲",
    updatedAt: "2026-12-01 (最新披露)",
    style: "极度逆向 · 专盯估值泡沫",
    summary: "12 月初公开披露做空 AAPL、KO、COST、JPM，认为避险资金把消费与权重龙头估值推得过高。",
    moves: [
      { ticker: "AAPL", action: "做空", note: "认为 37x+ PE 估值偏高" },
      { ticker: "COST", action: "做空", note: "动态 PE 近 50x，财报前风险收益比差" },
      { ticker: "KO", action: "做空", note: "认为可口可乐估值处于 25 年高位" },
      { ticker: "JPM", action: "做空", note: "逆向押注高利率周期尾声" },
    ],
  },
];
