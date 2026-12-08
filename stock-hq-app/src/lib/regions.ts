export type RegionCode = "CN" | "CA" | "AU" | "US" | "HK" | "GB";

export interface RegionConfig {
  code: RegionCode;
  flag: string;
  name: string;
  currency: "CNY" | "CAD" | "AUD" | "USD" | "HKD" | "GBP";
  symbol: string;
  currencyName: string;
  defaultRate: number; // 1 USD -> local currency
  useXueqiu: boolean;
}

export const REGIONS: RegionConfig[] = [
  {
    code: "CN",
    flag: "🇨🇳",
    name: "中国大陆",
    currency: "CNY",
    symbol: "¥",
    currencyName: "人民币",
    defaultRate: 7.2,
    useXueqiu: true,
  },
  {
    code: "CA",
    flag: "🇨🇦",
    name: "加拿大",
    currency: "CAD",
    symbol: "CA$",
    currencyName: "加元",
    defaultRate: 1.425,
    useXueqiu: false,
  },
  {
    code: "AU",
    flag: "🇦🇺",
    name: "澳大利亚",
    currency: "AUD",
    symbol: "A$",
    currencyName: "澳元",
    defaultRate: 1.52,
    useXueqiu: false,
  },
  {
    code: "US",
    flag: "🇺🇸",
    name: "美国",
    currency: "USD",
    symbol: "$",
    currencyName: "美元",
    defaultRate: 1,
    useXueqiu: false,
  },
  {
    code: "HK",
    flag: "🇭🇰",
    name: "中国香港",
    currency: "HKD",
    symbol: "HK$",
    currencyName: "港币",
    defaultRate: 7.8,
    useXueqiu: false,
  },
  {
    code: "GB",
    flag: "🇬🇧",
    name: "英国",
    currency: "GBP",
    symbol: "£",
    currencyName: "英镑",
    defaultRate: 0.77,
    useXueqiu: false,
  },
];

export function getRegion(code: RegionCode): RegionConfig {
  return REGIONS.find((r) => r.code === code) || REGIONS[1];
}

export interface UserProfile {
  region: RegionCode;
  experience: "beginner" | "intermediate" | "advanced";
  budgetUsd: number;
  etfPct: number;
  defPct: number;
  techPct: number;
  risk: "conservative" | "balanced" | "aggressive";
  completed: boolean;
}

export const DEFAULT_FX_RATES: Record<string, number> = {
  USD: 1,
  CAD: 1.425,
  CNY: 7.2,
  AUD: 1.52,
  HKD: 7.8,
  GBP: 0.77,
};
