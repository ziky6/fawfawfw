import type { EvaluationResult, LiveStockData } from "@/lib/anchors";

export interface HoldingBrief {
  ticker: string;
  shares: number;
  avgCost?: number;
}

export interface TargetConsensusData {
  targetMean: number | null;
  targetLow: number | null;
  targetHigh: number | null;
  analystCount: number | null;
  recommendationKey?: string | null;
  revenueGrowth?: number | null;
  profitMargins?: number | null;
  returnOnEquity?: number | null;
}

export interface DimensionAnalysis {
  key: "fundamentals" | "riseWindow" | "price" | "allocation";
  title: string;
  icon: string;
  weightLabel: string;
  score: number; // 0-100
  tag: string;
  tone: "good" | "mid" | "warn";
  bullets: string[];
}

export interface DeepBuyReport {
  ticker: string;
  overallScore: number; // 0-100 (40% Fundamentals + 35% Rise Window/Outlook + 15% Price + 10% Allocation)
  scoreTitle: string;
  verdict: "顶级质地 · 上涨潜力强" | "基本面优良 · 具备上涨空间" | "质地稳健 · 需耐心等催化" | "基本面/空间偏弱 · 谨慎参与";
  verdictTone: "good" | "mid" | "warn";
  riseWindow: string;
  riseReason: string;
  targetMean: number;
  targetLow: number | null;
  targetHigh: number | null;
  analystCount: number | null;
  upsidePct: number;
  isLiveTarget: boolean;
  actionLine: string;
  summary: string;
  dimensions: DimensionAnalysis[];
}

interface StockProfile {
  moat: string;
  finance: string;
  outlook: string;
  risk: string;
  riseWindow: string;
  riseReason: string;
  refUpside?: number; // fallback consensus upside % when live target unavailable (e.g. preview/ETF)
  fundBonus?: number;
  outBonus?: number;
}

const PROFILES: Record<string, StockProfile> = {
  NVDA: {
    moat: "AI 算力芯片 + CUDA 软件生态绝对龙头，数据中心市占率超 80%，护城河极深",
    finance: "毛利率长期维持 70%+，营收与自由现金流高速扩张，盈利质量顶尖",
    outlook: "Blackwell / Rubin 架构放量叠加全球云厂商 AI 资本开支周期，中长期需求确定性强",
    risk: "估值对增速高度敏感，需警惕云巨头自研 ASIC 与出口管制政策波动",
    riseWindow: "1–3 个月（财报与算力订单催化）",
    riseReason: "每季度数据中心营收与毛利率指引是最直接触发器，回踩后修复速度通常很快",
    refUpside: 24,
    fundBonus: 20,
    outBonus: 18,
  },
  AAPL: {
    moat: "iOS 硬件+服务闭环生态，全球超 22 亿活跃设备带来极高用户粘性与复购",
    finance: "服务业务毛利率超 70%，每年巨额自由现金流与稳定回购托底每股收益",
    outlook: "Apple Intelligence 推动端侧 AI 换机潮，服务收入占比持续抬升",
    risk: "大中华区竞争加剧及硬件创新周期拉长可能限制短期爆发力",
    riseWindow: "3–6 个月（新品周期与服务增速）",
    riseReason: "走势偏稳健慢牛，通常随秋季新品周期与服务营收超预期逐步抬升",
    refUpside: 14,
    fundBonus: 18,
    outBonus: 12,
  },
  MSFT: {
    moat: "企业级云服务 Azure + Office 365 + Windows 三重护城河，切换成本极高",
    finance: "现金流极度稳健，AAA 级信用评级，利润率与资本回报率常年领先",
    outlook: "Copilot 商业化与 Azure AI 算力需求持续兑现，兼具成长与防守属性",
    risk: "AI 数据中心折旧与资本开支激增，短期可能压缩云业务利润率",
    riseWindow: "3–6 个月（Azure AI 增速兑现）",
    riseReason: "只要 Azure 季度增速企稳回升，机构资金会迅速回流推升估值",
    refUpside: 18,
    fundBonus: 20,
    outBonus: 15,
  },
  GOOG: {
    moat: "全球搜索与 YouTube 广告霸主，叠加 TPU 自研芯片与 Google Cloud 增长引擎",
    finance: "净现金充沛、广告现金牛稳健，且估值在科技七巨头中相对克制",
    outlook: "Gemini 融入搜索与云业务，AI 变现效率与云利润率持续改善",
    risk: "反垄断诉讼及生成式 AI 对传统搜索广告形态的长期冲击",
    riseWindow: "3–6 个月（云盈利释放与估值修复）",
    riseReason: "估值相对便宜，云业务利润率提升和反垄断靴子落地是主要上涨催化",
    refUpside: 19,
    fundBonus: 17,
    outBonus: 14,
  },
  GOOGL: {
    moat: "全球搜索与 YouTube 广告霸主，叠加 TPU 自研芯片与 Google Cloud 增长引擎",
    finance: "净现金充沛、广告现金牛稳健，估值在大型科技股中具备安全边际",
    outlook: "Gemini 融入搜索与云业务，AI 变现效率与云利润率持续改善",
    risk: "反垄断诉讼及生成式 AI 对传统搜索广告形态的长期冲击",
    riseWindow: "3–6 个月（云盈利释放与估值修复）",
    riseReason: "估值相对便宜，云业务利润率提升和反垄断靴子落地是主要上涨催化",
    refUpside: 19,
    fundBonus: 17,
    outBonus: 14,
  },
  AMZN: {
    moat: "北美电商履约网络 + 全球第一大公有云 AWS，规模效应难以复制",
    finance: "物流区域化降本+高毛利广告业务爆发，自由现金流进入强劲释放期",
    outlook: "AWS AI 工作负载加速增长，机器人自动化继续提升零售利润率",
    risk: "宏观消费放缓与云业务价格竞争可能带来阶段性波动",
    riseWindow: "3–6 个月（AWS 与利润率扩张）",
    riseReason: "盈利释放周期明确，季报自由现金流超预期往往直接打开上行通道",
    refUpside: 20,
    fundBonus: 17,
    outBonus: 15,
  },
  META: {
    moat: "全球超 30 亿日活社交矩阵（FB/IG/WhatsApp），精准广告算法壁垒极高",
    finance: "广告变现效率强劲，营业利润率与现金流创造能力处于行业前列",
    outlook: "AI 推荐与广告投放转化率持续提升，Llama 开源生态增强平台粘性",
    risk: "元宇宙 Reality Labs 持续亏损与高额 AI 资本开支引发市场担忧",
    riseWindow: "3–6 个月（广告单价与 AI 变现）",
    riseReason: "广告收入韧性极强，资本开支预期消化后具备较快修复能力",
    refUpside: 16,
    fundBonus: 17,
    outBonus: 13,
  },
  TSLA: {
    moat: "电动车品牌、超充网络与端到端 FSD 自动驾驶数据规模领先",
    finance: "汽车毛利率受价格战承压，但储能 Megapack 业务高速放量贡献新利润",
    outlook: "Robotaxi 无人出租车、FSD 订阅及人形机器人 Optimus 打开远期想象空间",
    risk: "估值高度依赖 AI/自动驾驶兑现进度，若落地延期股价波动极大",
    riseWindow: "6–12 个月（事件驱动 · 波动剧烈）",
    riseReason: "属于强事件驱动标的，需等待 FSD/Robotaxi 关键里程碑或毛利率拐点",
    refUpside: 10,
    fundBonus: 5,
    outBonus: 12,
  },
  AMD: {
    moat: "x86 服务器 CPU 份额持续扩张，且是数据中心 AI GPU 领域最强的第二选择",
    finance: "数据中心业务占比快速提升，毛利率结构性改善",
    outlook: "MI350/MI400 系列加速切入大客户推理市场，EPYC 服务器 CPU 保持高景气",
    risk: "面对英伟达生态压制与客户自研芯片分流，需持续验证大单落地",
    riseWindow: "3–6 个月（AI 芯片放量验证）",
    riseReason: "市场在等 AI GPU 订单加速放量，一旦财报上调指引弹性很大",
    refUpside: 22,
    fundBonus: 11,
    outBonus: 13,
  },
  INTC: {
    moat: "拥有本土晶圆制造产线与庞大 x86 存量生态，具战略稀缺性",
    finance: "代工业务巨额投入导致短期亏损与现金流承压，正处于深度转型期",
    outlook: "18A 先进制程良率与外部大客户订单是未来 2 年翻身的核心胜负手",
    risk: "制程延期或客户导入不及预期可能继续侵蚀份额与利润",
    riseWindow: "12–24 个月（困境反转周期较长）",
    riseReason: "晶圆代工良率与扭亏需要数个季度验证，短期多以消息面脉冲为主",
    refUpside: 8,
    fundBonus: -12,
    outBonus: 0,
  },
  SNDK: {
    moat: "NAND 闪存与企业级 SSD 核心厂商，与铠侠合资晶圆厂具备成本优势",
    finance: "存储行业强周期属性明显，景气上行期盈利弹性极大",
    outlook: "AI 数据中心大容量企业级 SSD 需求爆发，有望拉长存储景气周期",
    risk: "存储芯片供需周期切换快，行业扩产或下游去库会导致业绩大幅回落",
    riseWindow: "3–6 个月（存储涨价周期驱动）",
    riseReason: "紧跟 NAND 合约价与 AI 企业级 SSD 备货周期，周期向上阶段涨幅快",
    refUpside: 18,
    fundBonus: 7,
    outBonus: 11,
  },
  VOO: {
    moat: "一键持有美国前 500 强龙头企业，自动优胜劣汰，极低费率（0.03%）",
    finance: "分散度极高，长期年化复利稳健，几乎不存在单公司暴雷风险",
    outlook: "分享美国科技与消费长期盈利增长，是最适合作为核心底仓的宽基 ETF",
    risk: "受美联储利率、经济衰退及权重科技股估值回调影响",
    riseWindow: "6–12 个月以上（长线稳健复利）",
    riseReason: "宽基指数不靠短期暴涨，历史年化约 9%–11%，时间越长胜率越高",
    refUpside: 11,
    fundBonus: 19,
    outBonus: 14,
  },
  QQQ: {
    moat: "聚焦纳斯达克前 100 非金融龙头，高度浓缩全球顶级科技成长资产",
    finance: "成分股普遍具备高毛利、高 ROE 与强现金流特征",
    outlook: "直接受益于 AI 革命、云计算与半导体长期景气周期",
    risk: "科技权重集中、波动率显著高于标普 500，忌在高位一次性重仓",
    riseWindow: "3–12 个月（随科技盈利周期抬升）",
    riseReason: "由科技巨头盈利与降息预期共同驱动，中期向上斜率高于标普 500",
    refUpside: 14,
    fundBonus: 16,
    outBonus: 15,
  },
  SPMO: {
    moat: "标普 500 动量因子 ETF，定期调仓自动切换至市场最强势龙头股",
    finance: "自带趋势跟踪机制，牛市弹性强于普通标普 500 指数",
    outlook: "在趋势延续行情中超额收益明显，适合搭配宽基提升组合进攻性",
    risk: "市场风格急剧切换或暴跌初期，动量因子可能出现较大回撤",
    riseWindow: "3–9 个月（趋势延续期表现突出）",
    riseReason: "在右侧牛市与主线清晰阶段上涨速度快，震荡市需耐心持有",
    refUpside: 13,
    fundBonus: 14,
    outBonus: 12,
  },
  KO: {
    moat: "全球最强消费品牌与渠道网络之一，定价权可抵御通胀",
    finance: "现金流极其稳定，连续超 60 年提高股息，熊市抗跌属性突出",
    outlook: "新兴市场渗透与无糖健康饮品矩阵支撑稳健低速增长",
    risk: "成长天花板较清晰，牛市中容易跑输科技成长股",
    riseWindow: "6–12 个月（稳健吃息+温和上涨）",
    riseReason: "偏防御收息资产，大盘震荡或降息周期更容易跑出相对收益",
    refUpside: 9,
    fundBonus: 15,
    outBonus: 6,
  },
  // A-share major profiles
  "600519.SS": {
    moat: "高端白酒绝对霸主，品牌稀缺性与社交属性极强，几乎无直接替代品",
    finance: "毛利率超 90%、净利率超 50%，现金流充沛且高分红回馈股东",
    outlook: "直营渠道（i茅台）占比提升叠加消费复苏，长期仍是核心蓝筹压舱石",
    risk: "商务宴请需求波动及批价短期承压可能影响市场情绪",
    riseWindow: "6–12 个月（消费复苏与旺季催化）",
    riseReason: "需配合飞天批价企稳、中秋/春节动销数据与内需政策发力迎来估值修复",
    refUpside: 18,
    fundBonus: 20,
    outBonus: 11,
  },
  "300750.SZ": {
    moat: "全球动力电池与储能电池双料第一，规模、研发与供应链议价能力断层领先",
    finance: "盈利能力远超二三线电池厂，经营性现金流充沛、资产负债表健康",
    outlook: "全球新能源车渗透+海外建厂+AI 数据中心储能爆发打开第二曲线",
    risk: "欧美地缘政策限制及上游锂矿/行业价格战波动",
    riseWindow: "3–6 个月（储能订单与季报验证）",
    riseReason: "业绩确定性在 A 股制造龙头中最强，大盘回暖时往往率先领涨",
    refUpside: 20,
    fundBonus: 19,
    outBonus: 15,
  },
  "002594.SZ": {
    moat: "全球新能源汽车销量龙头，垂直整合电池/芯片/整车带来极致成本优势",
    finance: "规模效应推动单车盈利稳健，研发投入与现金储备行业领先",
    outlook: "高端化（仰望/腾势）+智驾平权+海外出口建厂驱动未来 3 年增量",
    risk: "国内车市价格战持续白热化与海外关税壁垒",
    riseWindow: "3–6 个月（月度销量与海外放量）",
    riseReason: "每月 1 号公布的销量数据及海外工厂投产节奏是高频催化剂",
    refUpside: 19,
    fundBonus: 16,
    outBonus: 14,
  },
  "601318.SS": {
    moat: "国内综合金融与寿险龙头，客户基础庞大、代理人渠道持续改革",
    finance: "高股息率提供扎实安全垫，资产端对权益市场弹性明显",
    outlook: "寿险新业务价值回暖叠加资本市场回升，有望迎来戴维斯双击",
    risk: "长端利率下行周期对险企固收投资收益率形成长期考验",
    riseWindow: "3–9 个月（跟随大盘与利率修复）",
    riseReason: "强顺周期蓝筹，A 股成交量放大或稳增长政策出台时弹性显著",
    refUpside: 16,
    fundBonus: 13,
    outBonus: 10,
  },
  "600036.SS": {
    moat: "A 股零售银行标杆，低成本活期存款与高净值财富管理客群壁垒深厚",
    finance: "ROE 与拨备覆盖率常年居股份行首位，高分红防御属性强",
    outlook: "随着息差逐步企稳与财富管理手续费回暖，具备稳健修复空间",
    risk: "净息差收窄压力与宏观信贷需求偏弱的阶段性拖累",
    riseWindow: "6–12 个月（高股息稳步抬升）",
    riseReason: "以稳健吃分红和缓慢估值修复为主，适合中长线配置",
    refUpside: 13,
    fundBonus: 15,
    outBonus: 8,
  },
  "600900.SS": {
    moat: "全球最大水电上市公司，坐拥长江干流核心梯级电站，资源不可复制",
    finance: "类永续现金牛，折旧后利润率极高，分红承诺明确，抗跌性极佳",
    outlook: "六库联调提升发电效率+绿电/抽水蓄能拓展，是稳健底仓首选之一",
    risk: "来水偏枯的气候波动，以及牛市情绪高涨时弹性弱于科技股",
    riseWindow: "6–12 个月（长线收息+低波慢涨）",
    riseReason: "红利资产代表，在利率下行期与震荡市表现最稳，不追求短期暴涨",
    refUpside: 10,
    fundBonus: 17,
    outBonus: 10,
  },
  "510300.SS": {
    moat: "覆盖 A 股最具代表性的 300 家核心大盘蓝筹，费率低廉、流动性极佳",
    finance: "天然分散单票风险，估值处于历史相对合理区间，股息率有支撑",
    outlook: "直接受益于国内政策发力、盈利周期修复与中长期资金入市",
    risk: "受宏观经济复苏节奏与大盘整体风险偏好影响",
    riseWindow: "6–12 个月（政策与经济周期驱动）",
    riseReason: "代表 A 股核心资产整体表现，逢低分批配置等待盈利周期回升",
    refUpside: 12,
    fundBonus: 16,
    outBonus: 12,
  },
};

function clamp(v: number, lo = 15, hi = 98): number {
  return Math.max(lo, Math.min(hi, Math.round(v)));
}

export function buildDeepBuyReport(
  stock: LiveStockData,
  ev: EvaluationResult,
  holdings: HoldingBrief[],
  priceMap: Record<string, number>,
  mode: "us" | "ashare" = "us",
  targetData?: TargetConsensusData | null
): DeepBuyReport {
  const sym = stock.ticker.toUpperCase();
  const profile = PROFILES[sym] || PROFILES[sym.replace(".TO", "")];
  const curr = mode === "ashare" ? "¥" : "$";

  // Resolve Institutional Consensus Mean Target Price
  const isLiveTarget = Boolean(targetData?.targetMean && targetData.targetMean > 0);
  let targetMean: number;
  if (isLiveTarget && targetData?.targetMean) {
    targetMean = targetData.targetMean;
  } else if (profile?.refUpside !== undefined) {
    // Anchor to a blend of current price & 52w mid-high so it stays realistic
    targetMean = Number((stock.price * (1 + profile.refUpside / 100)).toFixed(2));
  } else {
    const baseUpside = stock.category === "etf" ? 0.11 : stock.category === "defensive" ? 0.09 : 0.15;
    const blended = Math.max(stock.price * (1 + baseUpside * 0.5), (stock.price + stock.high52) * 0.52);
    targetMean = Number(Math.min(stock.price * 1.32, blended).toFixed(2));
  }
  const targetLow = isLiveTarget ? (targetData?.targetLow ?? null) : null;
  const targetHigh = isLiveTarget ? (targetData?.targetHigh ?? null) : null;
  const analystCount = isLiveTarget ? (targetData?.analystCount ?? null) : null;
  const upsidePct = stock.price > 0 ? ((targetMean - stock.price) / stock.price) * 100 : 0;

  // 1. 公司基本面 (40% weight — core driver of this score!)
  let fundScore = 62 + (profile?.fundBonus ?? 0);
  const fundBullets: string[] = [];

  if (profile) {
    fundBullets.push(profile.moat);
    fundBullets.push(profile.finance);
  } else if (stock.category === "etf") {
    fundScore += 15;
    fundBullets.push("宽基指数分散持有一篮子龙头企业，自带优胜劣汰机制，无单公司暴雷风险");
    fundBullets.push("核心看成分股整体盈利增速与指数估值水平，适合作为长期复利底仓");
  } else if (stock.category === "defensive") {
    fundScore += 9;
    fundBullets.push("偏向消费/公用事业/金融等稳健板块，现金流与分红能见度高，抗周期能力较强");
  } else {
    fundBullets.push(`所属${stock.sector || "科技/成长"}赛道，核心看营收增速、技术护城河与行业市占率`);
  }

  // Live Yahoo financialData enrichment (revenueGrowth, ROE, profitMargins)
  if (typeof targetData?.revenueGrowth === "number") {
    const rg = targetData.revenueGrowth * 100;
    if (rg >= 18) {
      fundScore += 8;
      fundBullets.push(`最新营收同比高增 +${rg.toFixed(1)}%，业务处于强劲扩张期`);
    } else if (rg >= 5) {
      fundScore += 3;
      fundBullets.push(`最新营收同比增长 +${rg.toFixed(1)}%，保持稳健扩张`);
    } else if (rg < 0) {
      fundScore -= 7;
      fundBullets.push(`最新营收同比下滑 ${rg.toFixed(1)}%，需关注主营业务拐点`);
    }
  }
  if (typeof targetData?.returnOnEquity === "number" && targetData.returnOnEquity > 0) {
    const roe = targetData.returnOnEquity * 100;
    if (roe >= 20) {
      fundScore += 6;
      fundBullets.push(`净资产收益率 ROE 高达 ${roe.toFixed(1)}%，资本回报与赚钱效率一流`);
    } else if (roe >= 12) {
      fundScore += 2;
    }
  }

  const pe = stock.forwardPE || stock.trailingPE;
  if (pe && pe > 0 && stock.category !== "etf") {
    if (pe <= 18) {
      fundScore += 7;
      fundBullets.push(`市盈率约 ${pe.toFixed(1)} 倍，估值安全边际较足`);
    } else if (pe <= 35) {
      fundScore += 2;
      fundBullets.push(`市盈率约 ${pe.toFixed(1)} 倍，估值与成长性基本匹配`);
    } else {
      fundScore -= 6;
      fundBullets.push(`市盈率约 ${pe.toFixed(1)} 倍，已计入较高增长预期，需靠业绩持续兑现`);
    }
  }

  if (stock.earningsHistory && stock.earningsHistory.length > 0) {
    const beats = stock.earningsHistory.filter((q) => (q.surprisePct ?? 0) > 0).length;
    if (beats >= Math.ceil(stock.earningsHistory.length * 0.75)) {
      fundScore += 4;
      fundBullets.push(`近 ${stock.earningsHistory.length} 季财报有 ${beats} 次超预期，业绩兑现力强`);
    }
  }
  fundScore = clamp(fundScore);
  const fundTag = fundScore >= 78 ? "基本面顶级" : fundScore >= 62 ? "质地稳健" : "基本面偏弱";
  const fundTone: "good" | "mid" | "warn" = fundScore >= 78 ? "good" : fundScore >= 62 ? "mid" : "warn";

  // 2. 未来多久会涨（上涨窗口与催化 — 35% weight!）
  let riseScore = 60 + (profile?.outBonus ?? 0);
  const riseBullets: string[] = [];

  let riseWindow = profile?.riseWindow || "";
  let riseReason = profile?.riseReason || "";

  if (!riseWindow) {
    if (stock.category === "etf") {
      riseWindow = "6–12 个月以上（长线慢牛复利）";
      riseReason = "指数资产随宏观经济与企业盈利周期稳步上行，越拉长周期胜率越高";
    } else if (upsidePct >= 20 && stock.ma50 && stock.price < stock.ma50) {
      riseWindow = "1–3 个月（超跌修复窗口）";
      riseReason = "现价较机构预测均价折价明显且回踩 50 日均线，催化落地后易迎来修复反弹";
    } else if (upsidePct >= 12) {
      riseWindow = "3–6 个月（财报与景气兑现）";
      riseReason = "机构普遍看好中短期盈利释放，下 1–2 个季报是关键加速节点";
    } else {
      riseWindow = "6–12 个月（消化估值/等待新催化）";
      riseReason = "当前已接近机构目标均价，短期大涨空间有限，需等业绩把估值消化出来";
    }
  }

  // Factor analyst consensus upside into riseScore
  if (upsidePct >= 20) {
    riseScore += 14;
  } else if (upsidePct >= 10) {
    riseScore += 7;
  } else if (upsidePct < 2) {
    riseScore -= 12;
  }

  riseBullets.push(`预计上涨窗口：${riseWindow}`);
  riseBullets.push(`时间逻辑：${riseReason}`);
  if (profile) {
    riseBullets.push(`核心催化：${profile.outlook}`);
    riseBullets.push(`主要风险：${profile.risk}`);
  }
  if (stock.preEarnings) {
    riseBullets.push(`⚠️ 财报临近${stock.nextEarningsDate ? `（${stock.nextEarningsDate}）` : ""}，财报日往往直接决定未来 1–3 个月方向`);
  }
  riseScore = clamp(riseScore);
  const riseTag = riseScore >= 76 ? "催化强劲" : riseScore >= 60 ? "中期向好" : "空间受限";
  const riseTone: "good" | "mid" | "warn" = riseScore >= 76 ? "good" : riseScore >= 60 ? "mid" : "warn";

  // 3. 价格与目标空间 (15% weight)
  let priceScore = 58;
  const priceBullets: string[] = [];
  const range52 = Math.max(0.01, stock.high52 - stock.low52);
  const pos52 = Math.max(0, Math.min(1, (stock.price - stock.low52) / range52));
  const posPct = Math.round(pos52 * 100);

  priceBullets.push(
    isLiveTarget
      ? `华尔街/机构平均预测价 ${curr}${targetMean.toFixed(2)}（取自 ${analystCount || "多家"} 家机构平均数），距现价 ${upsidePct >= 0 ? "+" : ""}${upsidePct.toFixed(1)}%`
      : `参考机构/模型预测均价 ${curr}${targetMean.toFixed(2)}，距现价潜在空间 ${upsidePct >= 0 ? "+" : ""}${upsidePct.toFixed(1)}%`
  );
  if (pos52 <= 0.35) {
    priceScore += 20;
    priceBullets.push(`位于 52 周偏低区间（${posPct}% 分位），当前位置安全垫较厚`);
  } else if (pos52 <= 0.65) {
    priceScore += 8;
    priceBullets.push(`位于 52 周中枢区（${posPct}% 分位），结合第一买点 ${curr}${(ev.buy1?.price ?? stock.price).toFixed(2)} 分批布局`);
  } else {
    priceScore -= 12;
    priceBullets.push(`位于 52 周偏高位（${posPct}% 分位），距第一买点 ${curr}${(ev.buy1?.price ?? stock.price).toFixed(2)} 较远，切忌一把梭哈`);
  }
  if (upsidePct >= 15) priceScore += 10;
  else if (upsidePct < 0) priceScore -= 12;
  priceScore = clamp(priceScore);
  const priceTag = priceScore >= 74 ? "空间充足" : priceScore >= 56 ? "价格合理" : "偏贵/空间窄";
  const priceTone: "good" | "mid" | "warn" = priceScore >= 74 ? "good" : priceScore >= 56 ? "mid" : "warn";

  // 4. 持仓配比 (10% weight)
  let totalPortfolio = 0;
  for (const item of holdings) {
    const px = priceMap[item.ticker] ?? item.avgCost ?? 0;
    totalPortfolio += Math.max(0, item.shares * px);
  }
  const curHolding = holdings.find((h) => h.ticker.toUpperCase() === sym);
  const curValue = curHolding ? Math.max(0, curHolding.shares * stock.price) : 0;
  const weight = totalPortfolio > 0 ? (curValue / totalPortfolio) * 100 : 0;
  const [minW, maxW] =
    stock.category === "etf"
      ? [15, 35]
      : stock.category === "defensive"
      ? [8, 16]
      : [5, 15];

  let allocScore = 76;
  let allocTag = "配比健康";
  const allocBullets: string[] = [];

  if (!curHolding || curHolding.shares <= 0) {
    allocScore = 82;
    allocTag = "空仓可配";
    allocBullets.push(`当前占比 0%，建议目标配比 ${minW}%–${maxW}%，可分 3 批逐步建仓`);
  } else if (weight < minW) {
    allocScore = 84;
    allocTag = "轻仓有空间";
    allocBullets.push(`当前持仓 ${curHolding.shares} 股（占比 ${weight.toFixed(1)}%），低于建议区间 ${minW}%–${maxW}%，有加仓空间`);
  } else if (weight <= maxW) {
    allocScore = 66;
    allocTag = "仓位适中";
    allocBullets.push(`当前占比 ${weight.toFixed(1)}%，已在合理区间（${minW}%–${maxW}%），仅大跌时小幅低吸`);
  } else {
    allocScore = 36;
    allocTag = "仓位偏重";
    allocBullets.push(`当前占比高达 ${weight.toFixed(1)}%（超建议上限 ${maxW}%），集中度偏高，优先分散到其他优质资产`);
  }
  allocScore = clamp(allocScore);
  const allocTone: "good" | "mid" | "warn" = allocScore >= 72 ? "good" : allocScore >= 55 ? "mid" : "warn";

  // Weighted Composite Score: 40% Fundamentals + 35% Rise Window/Outlook + 15% Price/Upside + 10% Allocation
  const overallScore = clamp(
    fundScore * 0.4 + riseScore * 0.35 + priceScore * 0.15 + allocScore * 0.1
  );

  let verdict: DeepBuyReport["verdict"];
  let verdictTone: DeepBuyReport["verdictTone"];
  let actionLine: string;

  if (overallScore >= 80) {
    verdict = "顶级质地 · 上涨潜力强";
    verdictTone = "good";
    actionLine = `基本面护城河深厚，机构均价指向 ${curr}${targetMean.toFixed(2)}（${upsidePct >= 0 ? "+" : ""}${upsidePct.toFixed(1)}%），预计 ${riseWindow.split("（")[0]} 内具备上涨催化。`;
  } else if (overallScore >= 68) {
    verdict = "基本面优良 · 具备上涨空间";
    verdictTone = "good";
    actionLine = `公司质地扎实，机构预测均价 ${curr}${targetMean.toFixed(2)}（${upsidePct >= 0 ? "+" : ""}${upsidePct.toFixed(1)}%），配合「${riseWindow.split("（")[0]}」节奏逢低分批布局更稳。`;
  } else if (overallScore >= 55) {
    verdict = "质地稳健 · 需耐心等催化";
    verdictTone = "mid";
    actionLine = `基本面无大碍，但机构均价 ${curr}${targetMean.toFixed(2)} 显示短期弹性一般，建议按「${riseWindow.split("（")[0]}」耐心拿住或等回调买点。`;
  } else {
    verdict = "基本面/空间偏弱 · 谨慎参与";
    verdictTone = "warn";
    actionLine = `基本面承压或短期上涨空间偏窄（参考均价 ${curr}${targetMean.toFixed(2)}），建议控制仓位、等业绩拐点确认。`;
  }

  const summary = `质地与潜力分 ${overallScore}/100（基本面 40% · 未来上涨 35% · 价格空间 15% · 配比 10%），与顶部「买点锚点」区分展示。`;

  return {
    ticker: stock.ticker,
    overallScore,
    scoreTitle: "质地与潜力分",
    verdict,
    verdictTone,
    riseWindow,
    riseReason,
    targetMean,
    targetLow,
    targetHigh,
    analystCount,
    upsidePct,
    isLiveTarget,
    actionLine,
    summary,
    dimensions: [
      { key: "fundamentals", title: "公司基本面", icon: "🏢", weightLabel: "权重 40%", score: fundScore, tag: fundTag, tone: fundTone, bullets: fundBullets },
      { key: "riseWindow", title: "未来多久会涨", icon: "⏱️", weightLabel: "权重 35%", score: riseScore, tag: riseTag, tone: riseTone, bullets: riseBullets },
      { key: "price", title: "目标价与位置", icon: "🎯", weightLabel: "权重 15%", score: priceScore, tag: priceTag, tone: priceTone, bullets: priceBullets },
      { key: "allocation", title: "持仓配比", icon: "⚖️", weightLabel: "权重 10%", score: allocScore, tag: allocTag, tone: allocTone, bullets: allocBullets },
    ],
  };
}
