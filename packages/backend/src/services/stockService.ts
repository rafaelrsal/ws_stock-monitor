import { AssetType, PrismaClient } from '@prisma/client';
import { NotFoundError } from '../utils/errors';
import { ALL_TICKERS, EXCHANGES, getQuote } from './marketDataService';
import type { StockQuote, ExchangeCode } from './marketDataService';

const prisma = new PrismaClient();

// Simple in-memory cache for latest prices, keyed by ticker.
// TODO: Replace with Redis (or another shared cache) once running multiple backend instances,
// so all instances see the same latest price and cache invalidation is centralized.
const latestPriceCache = new Map<string, StockQuote>();

export async function listStocks() {
  return prisma.stock.findMany({ include: { exchange: true }, orderBy: { ticker: 'asc' } });
}

/** Case-insensitive partial match search on ticker or name, capped to a reasonable page size. Optionally filtered by asset type and/or exchange. */
export async function searchStocks(query: string, assetType?: AssetType, exchange?: ExchangeCode) {
  const q = query.trim();
  const where: Record<string, unknown> = {};
  if (assetType) where.assetType = assetType;
  if (exchange) where.exchange = { code: exchange };

  if (!q) {
    return prisma.stock.findMany({ where, include: { exchange: true }, orderBy: { ticker: 'asc' }, take: 20 });
  }
  return prisma.stock.findMany({
    where: {
      ...where,
      OR: [
        { ticker: { contains: q, mode: 'insensitive' } },
        { name: { contains: q, mode: 'insensitive' } },
      ],
    },
    include: { exchange: true },
    orderBy: { ticker: 'asc' },
    take: 20,
  });
}

export async function getStockByTicker(ticker: string) {
  // Ticker is no longer globally unique (compound-unique with exchangeId), but
  // in practice real-world tickers from B3/NYSE/NASDAQ in this seed data never
  // collide, so a first-match lookup is sufficient for this simulation.
  const stock = await prisma.stock.findFirst({
    where: { ticker: ticker.toUpperCase() },
    include: { exchange: true },
  });
  if (!stock) {
    throw new NotFoundError(`Stock with ticker ${ticker} not found`);
  }
  return stock;
}

/** Ensures the three supported exchanges exist in the database, returning them keyed by code. */
export async function ensureExchangesSeeded(): Promise<Record<ExchangeCode, { id: string }>> {
  const result = {} as Record<ExchangeCode, { id: string }>;
  for (const info of Object.values(EXCHANGES)) {
    const exchange = await prisma.stockExchange.upsert({
      where: { code: info.code },
      update: {
        name: info.name,
        country: info.country,
        countryCode: info.countryCode,
        currency: info.currency,
        timezone: info.timezone,
        openTime: info.openTime,
        closeTime: info.closeTime,
      },
      create: {
        code: info.code,
        name: info.name,
        country: info.country,
        countryCode: info.countryCode,
        currency: info.currency,
        timezone: info.timezone,
        openTime: info.openTime,
        closeTime: info.closeTime,
      },
    });
    result[info.code] = { id: exchange.id };
  }
  return result;
}

export async function ensureStocksSeeded() {
  const exchanges = await ensureExchangesSeeded();
  for (const t of ALL_TICKERS) {
    const exchangeId = exchanges[t.exchange].id;
    const existing = await prisma.stock.findFirst({ where: { ticker: t.ticker, exchangeId } });
    if (!existing) {
      await prisma.stock.create({
        data: { ticker: t.ticker, name: t.name, sector: t.sector, assetType: t.assetType as AssetType, exchangeId },
      });
    }
  }
}

/** Fetches (and caches) the latest quote for a ticker. */
export function fetchLatestQuote(ticker: string): StockQuote {
  const quote = getQuote(ticker);
  latestPriceCache.set(quote.ticker, quote);
  return quote;
}

export function getCachedQuote(ticker: string): StockQuote | undefined {
  return latestPriceCache.get(ticker.toUpperCase());
}

export function getAllCachedQuotes(): StockQuote[] {
  return Array.from(latestPriceCache.values());
}
