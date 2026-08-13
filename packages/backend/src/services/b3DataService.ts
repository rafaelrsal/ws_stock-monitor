// Mock B3 (Brazilian stock exchange) data provider.
// TODO: Replace with a real B3 market-data integration (e.g., a licensed data vendor API).
// This service simulates realistic price movement using a random-walk model per ticker.

export interface StockQuote {
  ticker: string;
  price: number;
  previousClose: number;
  open: number;
  high: number;
  low: number;
  change: number;
  changePercent: number;
  timestamp: number;
}

interface TickerSeed {
  ticker: string;
  name: string;
  sector: string;
  basePrice: number;
}

// Starting reference prices roughly approximate real-world magnitudes (BRL).
export const B3_TICKERS: TickerSeed[] = [
  { ticker: 'PETR4', name: 'Petróleo Brasileiro S.A. - Petrobras', sector: 'Energy', basePrice: 38.5 },
  { ticker: 'VALE3', name: 'Vale S.A.', sector: 'Materials', basePrice: 62.3 },
  { ticker: 'ITUB4', name: 'Itaú Unibanco Holding S.A.', sector: 'Financials', basePrice: 32.1 },
  { ticker: 'BBDC4', name: 'Banco Bradesco S.A.', sector: 'Financials', basePrice: 14.8 },
  { ticker: 'ABEV3', name: 'Ambev S.A.', sector: 'Consumer Staples', basePrice: 12.4 },
  { ticker: 'WEGE3', name: 'WEG S.A.', sector: 'Industrials', basePrice: 40.7 },
  { ticker: 'MGLU3', name: 'Magazine Luiza S.A.', sector: 'Consumer Discretionary', basePrice: 2.15 },
  { ticker: 'RENT3', name: 'Localiza Rent a Car S.A.', sector: 'Industrials', basePrice: 45.9 },
  { ticker: 'B3SA3', name: 'B3 S.A. - Brasil, Bolsa, Balcão', sector: 'Financials', basePrice: 11.6 },
  { ticker: 'SUZB3', name: 'Suzano S.A.', sector: 'Materials', basePrice: 51.2 },
];

interface PriceState {
  price: number;
  previousClose: number;
  open: number;
  high: number;
  low: number;
}

// In-memory state for the random walk simulation, keyed by ticker.
const priceState = new Map<string, PriceState>();

function initState(): void {
  for (const t of B3_TICKERS) {
    priceState.set(t.ticker, {
      price: t.basePrice,
      previousClose: t.basePrice,
      open: t.basePrice,
      high: t.basePrice,
      low: t.basePrice,
    });
  }
}
initState();

/**
 * Advances the random walk for a single ticker and returns the new quote.
 * Volatility is bounded to keep simulated prices realistic (~0.5% max step).
 */
function stepTicker(ticker: string): StockQuote {
  const state = priceState.get(ticker);
  if (!state) {
    throw new Error(`Unknown ticker: ${ticker}`);
  }

  const volatility = 0.005; // 0.5% max move per tick
  const drift = (Math.random() - 0.5) * 2 * volatility;
  const newPrice = Math.max(0.01, state.price * (1 + drift));

  state.price = Math.round(newPrice * 100) / 100;
  state.high = Math.max(state.high, state.price);
  state.low = Math.min(state.low, state.price);
  priceState.set(ticker, state);

  const change = state.price - state.open;
  const changePercent = (change / state.open) * 100;

  return {
    ticker,
    price: state.price,
    previousClose: state.previousClose,
    open: state.open,
    high: state.high,
    low: state.low,
    change: Math.round(change * 100) / 100,
    changePercent: Math.round(changePercent * 100) / 100,
    timestamp: Date.now(),
  };
}

/** Returns a fresh simulated quote for a single ticker. */
export function getQuote(ticker: string): StockQuote {
  return stepTicker(ticker.toUpperCase());
}

/** Returns fresh simulated quotes for a list of tickers. */
export function getQuotes(tickers: string[]): StockQuote[] {
  return tickers.map((t) => getQuote(t));
}

/** Returns fresh simulated quotes for every supported B3 ticker. */
export function getAllQuotes(): StockQuote[] {
  return B3_TICKERS.map((t) => getQuote(t.ticker));
}

/** Resets the daily "previous close" reference and OHLC values to the current price for all tickers. */
export function markCloseOfDay(): void {
  for (const [ticker, state] of priceState.entries()) {
    priceState.set(ticker, {
      price: state.price,
      previousClose: state.price,
      open: state.price,
      high: state.price,
      low: state.price,
    });
  }
}

export function isSupportedTicker(ticker: string): boolean {
  return priceState.has(ticker.toUpperCase());
}
