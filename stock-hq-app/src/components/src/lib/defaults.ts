export interface Holding {
  ticker: string;
  shares: number;
  avgCost: number;
  targetShares: number;
  sellTarget?: number;
}

// Preloaded with user's exact Wealthsimple TFSA holdings
export const DEFAULT_HOLDINGS: Holding[] = [
  { ticker: "GOOG", shares: 2, avgCost: 271.0, targetShares: 4, sellTarget: 384.25 },
  { ticker: "SPMO", shares: 3, avgCost: 124.8, targetShares: 5, sellTarget: 156.0 },
  { ticker: "INTC", shares: 2, avgCost: 63.92, targetShares: 4, sellTarget: 135.23 },
  { ticker: "AMD", shares: 0.501, avgCost: 495.17, targetShares: 3, sellTarget: 625.59 },
  { ticker: "SNDK", shares: 4, avgCost: 140.07, targetShares: 5, sellTarget: 279.59 },
  { ticker: "NVDA", shares: 7, avgCost: 181.56, targetShares: 8, sellTarget: 231.2 },
];

export const TECH_UNIVERSE = ["GOOG", "AAPL", "MSFT", "NVDA", "AMD", "INTC", "SNDK", "TSLA", "META", "AMZN", "AVGO", "MU"];
export const DEFENSIVE_UNIVERSE = ["JNJ", "PG", "KO", "UNH", "WMT", "COST", "PEP", "MCD", "XOM", "NKE"];
export const ETF_UNIVERSE = ["VOO", "SPMO", "QQQ", "SPY"];

// Preloaded from user's Wealthsimple watchlist screenshots (60 tickers: US + TSX CAD + Indices)
export const DEFAULT_FAVORITES: string[] = [
  "VIX", "SOXL", "AMD", "SNDK", "DELL", "MU", "NVDA", "AMAT", "JPM", "TSM",
  "SPCX", "ANET", "NET", "BMO", "XSP", "QCOM", "AVGO", "ORCL", "DUOL", "ZSP.TO", "VFV.TO",
  "LEN", "BMO.TO", "TD.TO", "META", "PLTR", "QQQ", "RY.TO", "PG", "XEQT.TO", "MAR", "AMGN",
  "COST", "MRNA", "GOOG", "UNH", "GOOGL", "MCD", "AAPL", "TSLA", "BRK.B", "PEP", "DOL.TO",
  "MSFT", "KO", "BNO", "XLV", "VOO", "WMT", "NKE", "AMZN", "COKE", "MRU.TO",
  "PM", "LULU", "DIS", "JNJ", "V", "ANT", "NDX",
];
