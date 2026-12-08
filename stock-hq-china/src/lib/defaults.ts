export interface Holding {
  ticker: string;
  shares: number;
  avgCost: number;
  targetShares: number;
  sellTarget?: number;
}

// Public Edition: starts completely clean with zero personal holdings
export const DEFAULT_HOLDINGS: Holding[] = [];

export const TECH_UNIVERSE = ["GOOG", "AAPL", "MSFT", "NVDA", "AMD", "INTC", "SNDK", "TSLA", "META", "AMZN", "AVGO", "MU"];
export const DEFENSIVE_UNIVERSE = ["JNJ", "PG", "KO", "UNH", "WMT", "COST", "PEP", "MCD", "XOM", "NKE"];
export const ETF_UNIVERSE = ["VOO", "SPMO", "QQQ", "SPY"];

// Public Edition: starts completely clean with zero personal favorites
export const DEFAULT_FAVORITES: string[] = [];
