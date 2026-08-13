// Mock B3 (Brazilian stock exchange) data provider.
// TODO: Replace with a real B3 market-data integration (e.g., a licensed data vendor API).
// This service simulates realistic price movement using a random-walk model per ticker.

export type AssetType = 'STOCK' | 'FII';

export interface StockQuote {
  ticker: string;
  price: number;
  previousClose: number;
  open: number;
  high: number;
  low: number;
  change: number;
  changePercent: number;
  volume: number;
  assetType: AssetType;
  timestamp: number;
}

interface TickerSeed {
  ticker: string;
  name: string;
  sector: string;
  basePrice: number;
  assetType: AssetType;
}

// Starting reference prices roughly approximate real-world magnitudes (BRL).
export const B3_TICKERS: TickerSeed[] = [
  { ticker: 'PETR4', name: 'Petróleo Brasileiro S.A. - Petrobras', sector: 'Energy', basePrice: 38.5, assetType: 'STOCK' },
  { ticker: 'VALE3', name: 'Vale S.A.', sector: 'Materials', basePrice: 62.3, assetType: 'STOCK' },
  { ticker: 'ITUB4', name: 'Itaú Unibanco Holding S.A.', sector: 'Financials', basePrice: 32.1, assetType: 'STOCK' },
  { ticker: 'BBDC4', name: 'Banco Bradesco S.A.', sector: 'Financials', basePrice: 14.8, assetType: 'STOCK' },
  { ticker: 'ABEV3', name: 'Ambev S.A.', sector: 'Consumer Staples', basePrice: 12.4, assetType: 'STOCK' },
  { ticker: 'WEGE3', name: 'WEG S.A.', sector: 'Industrials', basePrice: 40.7, assetType: 'STOCK' },
  { ticker: 'MGLU3', name: 'Magazine Luiza S.A.', sector: 'Consumer Discretionary', basePrice: 2.15, assetType: 'STOCK' },
  { ticker: 'RENT3', name: 'Localiza Rent a Car S.A.', sector: 'Industrials', basePrice: 45.9, assetType: 'STOCK' },
  { ticker: 'B3SA3', name: 'B3 S.A. - Brasil, Bolsa, Balcão', sector: 'Financials', basePrice: 11.6, assetType: 'STOCK' },
  { ticker: 'SUZB3', name: 'Suzano S.A.', sector: 'Materials', basePrice: 51.2, assetType: 'STOCK' },
];

// Popular FIIs (Fundos de Investimento Imobiliário) - Brazilian REITs.
// FIIs typically trade in the R$8-R$150 range with lower volatility than stocks.
export const FII_TICKERS: TickerSeed[] = [
  { ticker: 'HGLG11', name: 'CSHG Logística', sector: 'Logística', basePrice: 165.0, assetType: 'FII' },
  { ticker: 'XPML11', name: 'XP Malls', sector: 'Shopping Centers', basePrice: 98.5, assetType: 'FII' },
  { ticker: 'MXRF11', name: 'Maxi Renda', sector: 'Papéis/CRI', basePrice: 10.2, assetType: 'FII' },
  { ticker: 'KNRI11', name: 'Kinea Renda Imobiliária', sector: 'Híbrido', basePrice: 135.0, assetType: 'FII' },
  { ticker: 'VISC11', name: 'Vinci Shopping Centers', sector: 'Shopping Centers', basePrice: 105.0, assetType: 'FII' },
  { ticker: 'HGBS11', name: 'Hedge Brasil Shopping', sector: 'Shopping Centers', basePrice: 190.0, assetType: 'FII' },
  { ticker: 'IRDM11', name: 'Iridium Recebíveis', sector: 'Papéis/CRI', basePrice: 95.0, assetType: 'FII' },
  { ticker: 'XPLG11', name: 'XP Log', sector: 'Logística', basePrice: 100.0, assetType: 'FII' },
  { ticker: 'BCFF11', name: 'BTG Pactual Fundo de Fundos', sector: 'Fundo de Fundos', basePrice: 68.0, assetType: 'FII' },
  { ticker: 'RECR11', name: 'REC Recebíveis', sector: 'Papéis/CRI', basePrice: 85.0, assetType: 'FII' },
];

/** All simulated tickers, combining stocks and FIIs. */
export const ALL_TICKERS: TickerSeed[] = [...B3_TICKERS, ...FII_TICKERS];

interface PriceState {
  price: number;
  previousClose: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  assetType: AssetType;
}

// In-memory state for the random walk simulation, keyed by ticker.
const priceState = new Map<string, PriceState>();

function randomVolume(assetType: AssetType): number {
  // Stocks trade in higher volume than FIIs on B3.
  return assetType === 'FII'
    ? Math.floor(100_000 + Math.random() * (5_000_000 - 100_000))
    : Math.floor(1_000_000 + Math.random() * (50_000_000 - 1_000_000));
}

function initState(): void {
  for (const t of ALL_TICKERS) {
    priceState.set(t.ticker, {
      price: t.basePrice,
      previousClose: t.basePrice,
      open: t.basePrice,
      high: t.basePrice,
      low: t.basePrice,
      volume: randomVolume(t.assetType),
      assetType: t.assetType,
    });
  }
}
initState();

/**
 * Advances the random walk for a single ticker and returns the new quote.
 * Volatility is bounded to keep simulated prices realistic (~0.5% max step
 * for stocks; FIIs move less since they trade with lower volatility).
 */
function stepTicker(ticker: string): StockQuote {
  const state = priceState.get(ticker);
  if (!state) {
    throw new Error(`Unknown ticker: ${ticker}`);
  }

  const volatility = state.assetType === 'FII' ? 0.002 : 0.005; // 0.2% for FIIs, 0.5% for stocks
  const drift = (Math.random() - 0.5) * 2 * volatility;
  const newPrice = Math.max(0.01, state.price * (1 + drift));

  state.price = Math.round(newPrice * 100) / 100;
  state.high = Math.max(state.high, state.price);
  state.low = Math.min(state.low, state.price);
  state.volume = randomVolume(state.assetType);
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
    volume: state.volume,
    assetType: state.assetType,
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

/** Returns fresh simulated quotes for every supported ticker (stocks + FIIs). */
export function getAllQuotes(): StockQuote[] {
  return ALL_TICKERS.map((t) => getQuote(t.ticker));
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
      volume: state.volume,
      assetType: state.assetType,
    });
  }
}

export function isSupportedTicker(ticker: string): boolean {
  return priceState.has(ticker.toUpperCase());
}
