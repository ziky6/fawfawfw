export interface GuruMove {
  ticker: string;
  action: "新进" | "加仓" | "重仓" | "减持" | "清仓" | "做空";
  weight?: string;
  note: string;
}

export interface GuruProfile {
  id: string;
  kind: "person" | "institution";
  name: string;
  fund: string;
  handle: string;
  aum: string;
  updatedAt: string;
  style: string;
  bio: string;
  summary: string;
  moves: GuruMove[];
}

export const GURUS: GuruProfile[] = [
  // ==================== 名人 (4 位) ====================
  {
    id: "ackman",
    kind: "person",
    name: "比尔·阿克曼",
    fund: "Pershing Square",
    handle: "@BillAckman",
    aum: "$30.8B",
    updatedAt: "2026-11-16 (Q3 13F)",
    style: "高度集中 · 优质垄断现金牛",
    bio: "潘兴广场资本创始人，华尔街著名激进价值投资者。只买极少数具备强定价权和护城河的北美垄断企业，长期重仓集中持股。",
    summary: "最新动向：核心仓位押注 UBER、AMZN、MSFT、META，新进 ICE，加仓 NFLX +17.8%，清仓 HTZ。",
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
    kind: "person",
    name: "木头姐 (Cathie Wood)",
    fund: "ARK Invest",
    handle: "@CathieDWood",
    aum: "$11.2B",
    updatedAt: "2026-12-07 (每日披露)",
    style: "高弹性 · 颠覆式科技与加密",
    bio: "方舟投资（ARK Invest）创始人兼首席投资官，以押注 AI、自动驾驶、基因编辑与加密金融等颠覆式前沿科技闻名，每日公开交易记录。",
    summary: "最新动向：12 月初加仓 COIN 并逢低买 GOOG；减持 PLTR、NET、NVDA 锁定浮盈。",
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
    kind: "person",
    name: "巴菲特 (伯克希尔)",
    fund: "Berkshire Hathaway",
    handle: "BRK.B",
    aum: "$304.2B",
    updatedAt: "2026-11-16 (Q3 13F)",
    style: "护城河价值 · 长期压舱石",
    bio: "「股神」沃伦·巴菲特缔造的价值投资旗舰，坚持以合理价格买进护城河极深、现金流充沛的顶级公司并超长期持有。",
    summary: "最新动向：前五大重仓（AAPL、AXP、KO、GOOG、BAC）占约 72%；Q3 增持 DAL。",
    moves: [
      { ticker: "AAPL", action: "重仓", weight: "24.9%", note: "第一大重仓（约 $75.9B），核心压舱石" },
      { ticker: "AXP", action: "重仓", weight: "15.2%", note: "美国运通长期不动" },
      { ticker: "KO", action: "重仓", weight: "11.3%", note: "可口可乐永久股息持仓" },
      { ticker: "GOOG", action: "重仓", note: "2026 年成为前五大重仓之一" },
      { ticker: "BAC", action: "减持", note: "继续温和压缩银行仓位" },
      { ticker: "DAL", action: "加仓", note: "Q3 增持达美航空" },
    ],
  },
  {
    id: "burry",
    kind: "person",
    name: "迈克尔·伯里 (大空头)",
    fund: "Scion Asset Management",
    handle: "@michaeljburry",
    aum: "逆向对冲",
    updatedAt: "2026-12-01 (最新披露)",
    style: "极度逆向 · 专盯估值泡沫",
    bio: "电影《大空头》原型人物，2008 年精准做空次贷危机一战成名。擅长在市场情绪最狂热时逆向出击，专盯估值透支的泡沫标的。",
    summary: "最新动向：12 月初公开披露做空 AAPL、KO、COST、JPM，认为避险龙头估值过高。",
    moves: [
      { ticker: "AAPL", action: "做空", note: "认为 37x+ PE 估值偏高" },
      { ticker: "COST", action: "做空", note: "动态 PE 近 50x，财报前风险收益比差" },
      { ticker: "KO", action: "做空", note: "认为可口可乐估值处于 25 年高位" },
      { ticker: "JPM", action: "做空", note: "逆向押注高利率周期尾声" },
    ],
  },

  // ==================== 机构 (5 家顶级机构) ====================
  {
    id: "blackrock",
    kind: "institution",
    name: "贝莱德 (BlackRock)",
    fund: "BlackRock Inc.",
    handle: "全球最大资管",
    aum: "$11.5T",
    updatedAt: "2026-11-16 (Q3 13F)",
    style: "全球核心指数 + AI 算力重仓",
    bio: "全球管理规模最大的资产管理巨头（超 11.5 万亿美元），旗下 iShares ETF 覆盖全球核心市场，是华尔街机构资金流向的第一风向标。",
    summary: "最新动向：美股前六大重仓集中在 NVDA、AAPL、MSFT、AMZN、META、AVGO，持续增配 AI 算力与云基建。",
    moves: [
      { ticker: "NVDA", action: "重仓", weight: "6.4%", note: "AI 基础设施核心第一梯队配置" },
      { ticker: "AAPL", action: "重仓", weight: "6.1%", note: "全球现金牛长期压舱石" },
      { ticker: "MSFT", action: "重仓", weight: "5.8%", note: "企业级云与 AI 核心重仓" },
      { ticker: "AMZN", action: "加仓", weight: "4.1%", note: "AWS 资本回报改善，季度继续小幅增持" },
      { ticker: "META", action: "重仓", weight: "2.9%", note: "广告 AI 变现核心持仓" },
      { ticker: "AVGO", action: "加仓", weight: "2.2%", note: "定制芯片与数据中心网络龙头" },
    ],
  },
  {
    id: "vanguard",
    kind: "institution",
    name: "先锋领航 (Vanguard)",
    fund: "The Vanguard Group",
    handle: "全球指数巨头",
    aum: "$10.1T",
    updatedAt: "2026-11-16 (Q3 13F)",
    style: "长期复利 · 宽基核心配置",
    bio: "全球低费率指数基金鼻祖（管理超 10.1 万亿美元），旗下 VOO / VFV 为北美散户与养老金最常用的长期定投底仓。",
    summary: "最新动向：稳步增持美股核心科技巨头与防守消费医疗龙头。",
    moves: [
      { ticker: "AAPL", action: "重仓", weight: "6.6%", note: "标普权重核心长期持有" },
      { ticker: "MSFT", action: "重仓", weight: "6.2%", note: "长期机构配置核心" },
      { ticker: "NVDA", action: "重仓", weight: "5.9%", note: "半导体核心权重" },
      { ticker: "GOOG", action: "重仓", weight: "3.7%", note: "搜索与云双引擎核心仓" },
      { ticker: "BRK.B", action: "重仓", weight: "1.9%", note: "金融与实体防御核心" },
      { ticker: "JNJ", action: "重仓", weight: "1.2%", note: "医疗现金牛长期配置" },
    ],
  },
  {
    id: "nbim",
    kind: "institution",
    name: "挪威主权基金 (NBIM)",
    fund: "Norges Bank Investment",
    handle: "全球最大主权基金",
    aum: "$1.8T",
    updatedAt: "2026-11-16 (最新披露)",
    style: "超长期主权资本 · 稳健成长",
    bio: "全球规模最大的主权财富基金（约 1.8 万亿美元），由挪威央行管理，以跨越数十年的超长视角投资全球顶级上市企业。",
    summary: "最新动向：重仓美国科技巨头及台积电，同时持有稳健消费医药压舱。",
    moves: [
      { ticker: "AAPL", action: "重仓", weight: "3.9%", note: "主权基金第一大单一持股" },
      { ticker: "MSFT", action: "重仓", weight: "3.6%", note: "长期稳健科技配置" },
      { ticker: "NVDA", action: "重仓", weight: "3.4%", note: "AI 产业长期核心敞口" },
      { ticker: "GOOG", action: "重仓", weight: "2.4%", note: "全球数字广告与云龙头" },
      { ticker: "TSM", action: "加仓", weight: "1.8%", note: "全球晶圆代工绝对龙头" },
      { ticker: "PG", action: "重仓", note: "必需消费抗周期配置" },
    ],
  },
  {
    id: "jpmorgan",
    kind: "institution",
    name: "摩根大通 (J.P. Morgan)",
    fund: "JPMorgan Chase & Co.",
    handle: "华尔街顶级投行",
    aum: "$1.4T",
    updatedAt: "2026-11-16 (Q3 13F)",
    style: "机构投研 · 成长与防御均衡",
    bio: "美国资产规模最大的商业与投资银行，旗下资管部门以深度基本面投研著称，配置强调科技成长与医疗防御双轮驱动。",
    summary: "最新动向：核心持仓覆盖科技龙头并逢低加仓 UNH 等医疗防守股平衡波动。",
    moves: [
      { ticker: "MSFT", action: "重仓", weight: "4.7%", note: "机构首选企业级 AI 平台" },
      { ticker: "NVDA", action: "重仓", weight: "4.3%", note: "算力资本开支主线" },
      { ticker: "AMZN", action: "加仓", weight: "3.5%", note: "云业务与利润率扩张" },
      { ticker: "UNH", action: "加仓", weight: "1.9%", note: "逢低配置医疗保险防守龙头" },
      { ticker: "META", action: "重仓", weight: "2.6%", note: "高现金流科技成长" },
      { ticker: "MA", action: "重仓", note: "支付网络长期稳健复利" },
    ],
  },
  {
    id: "goldman",
    kind: "institution",
    name: "高盛 (Goldman Sachs)",
    fund: "Goldman Sachs Group",
    handle: "华尔街风向标",
    aum: "$650B",
    updatedAt: "2026-11-16 (Q3 13F)",
    style: "高频机构轮动 · 把握景气周期",
    bio: "全球最具影响力的顶级投资银行之一，擅长捕捉宏观周期拐点与高景气行业轮动，机构研报与持仓变化常引导短期市场定价。",
    summary: "最新动向：重点押注 AI 芯片（NVDA、AVGO）、云巨头（MSFT、AMZN）与标普宽基。",
    moves: [
      { ticker: "NVDA", action: "重仓", weight: "4.1%", note: "半导体核心交易与配置标的" },
      { ticker: "MSFT", action: "重仓", weight: "3.9%", note: "AI 软件落地龙头" },
      { ticker: "AAPL", action: "重仓", weight: "3.5%", note: "核心权重压舱" },
      { ticker: "AVGO", action: "加仓", weight: "2.1%", note: "ASIC 定制芯片高景气" },
      { ticker: "META", action: "加仓", weight: "2.4%", note: "盈利上修驱动配置" },
      { ticker: "SPY", action: "重仓", note: "标普 500 核心对冲与底仓" },
    ],
  },
];
