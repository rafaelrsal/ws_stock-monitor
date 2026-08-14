// Mock multi-exchange market data provider (B3, NYSE, NASDAQ).
// TODO: Replace with real market-data integrations (e.g., a licensed data vendor API per exchange).
// This service simulates realistic price movement using a random-walk model per ticker.

export type AssetType = 'STOCK' | 'FII';
export type ExchangeCode = 'B3' | 'NYSE' | 'NASDAQ';

export interface ExchangeInfo {
  code: ExchangeCode;
  name: string;
  country: string;
  countryCode: string;
  currency: string;
  currencySymbol: string;
  flag: string;
  timezone: string;
  openTime: string; // HH:mm in the exchange's local timezone
  closeTime: string; // HH:mm in the exchange's local timezone
}

export const EXCHANGES: Record<ExchangeCode, ExchangeInfo> = {
  B3: {
    code: 'B3',
    name: 'B3 - Brasil, Bolsa, Balcão',
    country: 'Brazil',
    countryCode: 'BR',
    currency: 'BRL',
    currencySymbol: 'R$',
    flag: '🇧🇷',
    timezone: 'America/Sao_Paulo',
    openTime: '10:00',
    closeTime: '17:00',
  },
  NYSE: {
    code: 'NYSE',
    name: 'New York Stock Exchange',
    country: 'United States',
    countryCode: 'US',
    currency: 'USD',
    currencySymbol: '$',
    flag: '🇺🇸',
    timezone: 'America/New_York',
    openTime: '09:30',
    closeTime: '16:00',
  },
  NASDAQ: {
    code: 'NASDAQ',
    name: 'NASDAQ',
    country: 'United States',
    countryCode: 'US',
    currency: 'USD',
    currencySymbol: '$',
    flag: '🇺🇸',
    timezone: 'America/New_York',
    openTime: '09:30',
    closeTime: '16:00',
  },
};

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
  exchange: ExchangeCode;
  currency: string;
  currencySymbol: string;
  timestamp: number;
}

interface TickerSeed {
  ticker: string;
  name: string;
  sector: string;
  basePrice: number;
  assetType: AssetType;
  exchange: ExchangeCode;
}

// Starting reference prices roughly approximate real-world magnitudes (BRL).
export const B3_TICKERS: TickerSeed[] = [
  { ticker: 'PETR4', name: 'Petróleo Brasileiro S.A. - Petrobras', sector: 'Energy', basePrice: 38.5, assetType: 'STOCK', exchange: 'B3' },
  { ticker: 'VALE3', name: 'Vale S.A.', sector: 'Materials', basePrice: 62.3, assetType: 'STOCK', exchange: 'B3' },
  { ticker: 'ITUB4', name: 'Itaú Unibanco Holding S.A.', sector: 'Financials', basePrice: 32.1, assetType: 'STOCK', exchange: 'B3' },
  { ticker: 'BBDC4', name: 'Banco Bradesco S.A.', sector: 'Financials', basePrice: 14.8, assetType: 'STOCK', exchange: 'B3' },
  { ticker: 'ABEV3', name: 'Ambev S.A.', sector: 'Consumer Staples', basePrice: 12.4, assetType: 'STOCK', exchange: 'B3' },
  { ticker: 'WEGE3', name: 'WEG S.A.', sector: 'Industrials', basePrice: 40.7, assetType: 'STOCK', exchange: 'B3' },
  { ticker: 'MGLU3', name: 'Magazine Luiza S.A.', sector: 'Consumer Discretionary', basePrice: 2.15, assetType: 'STOCK', exchange: 'B3' },
  { ticker: 'RENT3', name: 'Localiza Rent a Car S.A.', sector: 'Industrials', basePrice: 45.9, assetType: 'STOCK', exchange: 'B3' },
  { ticker: 'B3SA3', name: 'B3 S.A. - Brasil, Bolsa, Balcão', sector: 'Financials', basePrice: 11.6, assetType: 'STOCK', exchange: 'B3' },
  { ticker: 'SUZB3', name: 'Suzano S.A.', sector: 'Materials', basePrice: 51.2, assetType: 'STOCK', exchange: 'B3' },
];

// Popular FIIs (Fundos de Investimento Imobiliário) - Brazilian REITs.
// FIIs typically trade in the R$8-R$150 range with lower volatility than stocks.
export const FII_TICKERS: TickerSeed[] = [
  { ticker: 'HGLG11', name: 'CSHG Logística', sector: 'Logística', basePrice: 165.0, assetType: 'FII', exchange: 'B3' },
  { ticker: 'XPML11', name: 'XP Malls', sector: 'Shopping Centers', basePrice: 98.5, assetType: 'FII', exchange: 'B3' },
  { ticker: 'MXRF11', name: 'Maxi Renda', sector: 'Papéis/CRI', basePrice: 10.2, assetType: 'FII', exchange: 'B3' },
  { ticker: 'KNRI11', name: 'Kinea Renda Imobiliária', sector: 'Híbrido', basePrice: 135.0, assetType: 'FII', exchange: 'B3' },
  { ticker: 'VISC11', name: 'Vinci Shopping Centers', sector: 'Shopping Centers', basePrice: 105.0, assetType: 'FII', exchange: 'B3' },
  { ticker: 'HGBS11', name: 'Hedge Brasil Shopping', sector: 'Shopping Centers', basePrice: 190.0, assetType: 'FII', exchange: 'B3' },
  { ticker: 'IRDM11', name: 'Iridium Recebíveis', sector: 'Papéis/CRI', basePrice: 95.0, assetType: 'FII', exchange: 'B3' },
  { ticker: 'XPLG11', name: 'XP Log', sector: 'Logística', basePrice: 100.0, assetType: 'FII', exchange: 'B3' },
  { ticker: 'BCFF11', name: 'BTG Pactual Fundo de Fundos', sector: 'Fundo de Fundos', basePrice: 68.0, assetType: 'FII', exchange: 'B3' },
  { ticker: 'RECR11', name: 'REC Recebíveis', sector: 'Papéis/CRI', basePrice: 85.0, assetType: 'FII', exchange: 'B3' },
];

// Popular NYSE-listed stocks (prices in USD).
export const NYSE_TICKERS: TickerSeed[] = [
  { ticker: 'AAPL', name: 'Apple Inc.', sector: 'Technology', basePrice: 190.0, assetType: 'STOCK', exchange: 'NYSE' },
  { ticker: 'JPM', name: 'JPMorgan Chase & Co.', sector: 'Finance', basePrice: 205.0, assetType: 'STOCK', exchange: 'NYSE' },
  { ticker: 'JNJ', name: 'Johnson & Johnson', sector: 'Healthcare', basePrice: 155.0, assetType: 'STOCK', exchange: 'NYSE' },
  { ticker: 'WMT', name: 'Walmart Inc.', sector: 'Retail', basePrice: 68.0, assetType: 'STOCK', exchange: 'NYSE' },
  { ticker: 'DIS', name: 'The Walt Disney Company', sector: 'Entertainment', basePrice: 112.0, assetType: 'STOCK', exchange: 'NYSE' },
  { ticker: 'KO', name: 'The Coca-Cola Company', sector: 'Consumer Goods', basePrice: 62.0, assetType: 'STOCK', exchange: 'NYSE' },
  { ticker: 'BA', name: 'The Boeing Company', sector: 'Aerospace', basePrice: 185.0, assetType: 'STOCK', exchange: 'NYSE' },
  { ticker: 'GS', name: 'The Goldman Sachs Group', sector: 'Finance', basePrice: 470.0, assetType: 'STOCK', exchange: 'NYSE' },
  { ticker: 'V', name: 'Visa Inc.', sector: 'Finance', basePrice: 275.0, assetType: 'STOCK', exchange: 'NYSE' },
  { ticker: 'PFE', name: 'Pfizer Inc.', sector: 'Healthcare', basePrice: 28.0, assetType: 'STOCK', exchange: 'NYSE' },
];

// Popular NASDAQ-listed stocks (prices in USD).
export const NASDAQ_TICKERS: TickerSeed[] = [
  { ticker: 'MSFT', name: 'Microsoft Corporation', sector: 'Technology', basePrice: 415.0, assetType: 'STOCK', exchange: 'NASDAQ' },
  { ticker: 'AMZN', name: 'Amazon.com, Inc.', sector: 'Technology/Retail', basePrice: 180.0, assetType: 'STOCK', exchange: 'NASDAQ' },
  { ticker: 'GOOGL', name: 'Alphabet Inc.', sector: 'Technology', basePrice: 165.0, assetType: 'STOCK', exchange: 'NASDAQ' },
  { ticker: 'META', name: 'Meta Platforms, Inc.', sector: 'Technology', basePrice: 490.0, assetType: 'STOCK', exchange: 'NASDAQ' },
  { ticker: 'TSLA', name: 'Tesla, Inc.', sector: 'Automotive/Technology', basePrice: 260.0, assetType: 'STOCK', exchange: 'NASDAQ' },
  { ticker: 'NVDA', name: 'NVIDIA Corporation', sector: 'Technology', basePrice: 880.0, assetType: 'STOCK', exchange: 'NASDAQ' },
  { ticker: 'NFLX', name: 'Netflix, Inc.', sector: 'Entertainment', basePrice: 605.0, assetType: 'STOCK', exchange: 'NASDAQ' },
  { ticker: 'AMD', name: 'Advanced Micro Devices, Inc.', sector: 'Technology', basePrice: 170.0, assetType: 'STOCK', exchange: 'NASDAQ' },
  { ticker: 'INTC', name: 'Intel Corporation', sector: 'Technology', basePrice: 43.0, assetType: 'STOCK', exchange: 'NASDAQ' },
  { ticker: 'PYPL', name: 'PayPal Holdings, Inc.', sector: 'Finance', basePrice: 62.0, assetType: 'STOCK', exchange: 'NASDAQ' },
];

/** All simulated tickers, combining B3 stocks, FIIs, and US-listed stocks. */
export const ALL_TICKERS: TickerSeed[] = [...B3_TICKERS, ...FII_TICKERS, ...NYSE_TICKERS, ...NASDAQ_TICKERS];

interface PriceState {
  price: number;
  previousClose: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  assetType: AssetType;
  exchange: ExchangeCode;
}

// In-memory state for the random walk simulation, keyed by ticker.
// NOTE: real-world tickers do not collide across B3/NYSE/NASDAQ in this seed data,
// so keying by ticker alone is sufficient for this simulation.
const priceState = new Map<string, PriceState>();

function isUsExchange(exchange: ExchangeCode): boolean {
  return exchange === 'NYSE' || exchange === 'NASDAQ';
}

function randomVolume(assetType: AssetType, exchange: ExchangeCode): number {
  if (isUsExchange(exchange)) {
    // US large-cap stocks trade in much higher volume.
    return Math.floor(10_000_000 + Math.random() * (100_000_000 - 10_000_000));
  }
  // B3: stocks trade in higher volume than FIIs.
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
      volume: randomVolume(t.assetType, t.exchange),
      assetType: t.assetType,
      exchange: t.exchange,
    });
  }
}
initState();

/**
 * Advances the random walk for a single ticker and returns the new quote.
 * Volatility is bounded to keep simulated prices realistic (~0.5% max step
 * for B3 stocks; FIIs move less; US large caps move slightly less than B3
 * stocks on a per-tick basis but trade at much higher volumes).
 */
function stepTicker(ticker: string): StockQuote {
  const state = priceState.get(ticker);
  if (!state) {
    // Defensive fallback: a ticker present in the DB but missing from the mock
    // price engine (e.g. stale seed data) should never break the whole
    // broadcast — return a neutral placeholder quote instead of throwing.
    console.warn(`marketDataService: unknown ticker "${ticker}", returning placeholder quote`);
    const fallback: StockQuote = {
      ticker,
      price: 0,
      previousClose: 0,
      open: 0,
      high: 0,
      low: 0,
      change: 0,
      changePercent: 0,
      volume: 0,
      assetType: 'STOCK',
      exchange: 'B3',
      currency: EXCHANGES.B3.currency,
      currencySymbol: EXCHANGES.B3.currencySymbol,
      timestamp: Date.now(),
    };
    return fallback;
  }

  let volatility = 0.005; // 0.5% default (B3 stocks)
  if (state.assetType === 'FII') volatility = 0.002; // 0.2% for FIIs
  else if (isUsExchange(state.exchange)) volatility = 0.004; // 0.4% for US large caps

  const drift = (Math.random() - 0.5) * 2 * volatility;
  const newPrice = Math.max(0.01, state.price * (1 + drift));

  state.price = Math.round(newPrice * 100) / 100;
  state.high = Math.max(state.high, state.price);
  state.low = Math.min(state.low, state.price);
  state.volume = randomVolume(state.assetType, state.exchange);
  priceState.set(ticker, state);

  const change = state.price - state.open;
  const changePercent = (change / state.open) * 100;
  const exchangeInfo = EXCHANGES[state.exchange];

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
    exchange: state.exchange,
    currency: exchangeInfo.currency,
    currencySymbol: exchangeInfo.currencySymbol,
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

/** Returns fresh simulated quotes for every supported ticker (all exchanges). */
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
      exchange: state.exchange,
    });
  }
}

export function isSupportedTicker(ticker: string): boolean {
  return priceState.has(ticker.toUpperCase());
}

/**
 * Returns whether the given exchange is currently within its regular trading
 * hours, based on its configured timezone and open/close times (local time,
 * Mon-Fri). This is a simplified simulation — it does not account for
 * exchange holidays.
 */
export function isMarketOpen(exchange: ExchangeCode): boolean {
  const info = EXCHANGES[exchange];
  const now = new Date();

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: info.timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  }).formatToParts(now);

  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? '';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');

  const isWeekday = !['Sat', 'Sun'].includes(weekday);
  if (!isWeekday) return false;

  const nowMinutes = hour * 60 + minute;
  const [openH, openM] = info.openTime.split(':').map(Number);
  const [closeH, closeM] = info.closeTime.split(':').map(Number);
  const openMinutes = openH * 60 + openM;
  const closeMinutes = closeH * 60 + closeM;

  return nowMinutes >= openMinutes && nowMinutes < closeMinutes;
}
