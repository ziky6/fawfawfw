import { round2 } from "./anchors";

export interface GoogleFinanceQuote {
  price: number;
  dayChg: number;
  exchange: string;
  url: string;
}

const EXCHANGES = ["NASDAQ", "NYSE", "NYSEARCA", "BATS"];

/**
 * Fetches live price from Google Finance public quote page as a real-time
 * source / fallback for any US stock or ETF.
 */
export async function fetchGoogleFinanceQuote(
  symbol: string,
  preferredExchange?: string
): Promise<GoogleFinanceQuote | null> {
  const clean = symbol.trim().toUpperCase().replace(".", "-");
  const candidates = preferredExchange
    ? [preferredExchange, ...EXCHANGES.filter((e) => e !== preferredExchange)]
    : EXCHANGES;

  const results = await Promise.allSettled(
    candidates.map(async (ex): Promise<GoogleFinanceQuote | null> => {
      const url = `https://www.google.com/finance/quote/${encodeURIComponent(clean)}:${ex}`;
      const res = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return null;
      const html = await res.text();
      const priceMatch = html.match(/data-last-price="([0-9.]+)"/);
      if (!priceMatch) return null;
      const price = round2(parseFloat(priceMatch[1]));
      if (!Number.isFinite(price) || price <= 0) return null;

      const prevMatch = html.match(/data-previous-close="([0-9.]+)"/);
      let dayChg = 0;
      if (prevMatch) {
        const prev = parseFloat(prevMatch[1]);
        if (prev > 0) dayChg = round2(((price - prev) / prev) * 100);
      }

      return { price, dayChg, exchange: ex, url };
    })
  );

  for (const r of results) {
    if (r.status === "fulfilled" && r.value) return r.value;
  }
  return null;
}

export function getGoogleFinanceUrl(ticker: string, exchange?: string): string {
  const clean = ticker.trim().toUpperCase();
  if (exchange) {
    return `https://www.google.com/finance/quote/${encodeURIComponent(clean)}:${exchange}`;
  }
  return `https://www.google.com/finance/quote/${encodeURIComponent(clean)}`;
}
