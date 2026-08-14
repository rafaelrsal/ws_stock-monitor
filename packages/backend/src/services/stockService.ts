import { AssetType, PrismaClient } from '@prisma/client';
import { BadRequestError, NotFoundError } from '../utils/errors';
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

export async function getStockByTicker(ticker: string, exchangeCode?: ExchangeCode) {
  // Ticker is no longer globally unique (compound-unique with exchangeId). If an
  // exchangeCode is given, resolve unambiguously to that exchange's listing. If
  // not, and the ticker exists on more than one exchange, ask the caller to
  // disambiguate rather than silently returning an arbitrary match.
  return resolveStockByTicker(ticker, exchangeCode);
}

/**
 * Resolves a stock either by exact `stockId` (unambiguous) or by `ticker`
 * (optionally scoped to a specific `exchangeCode`). Throws BadRequestError if
 * the ticker matches stocks on more than one exchange and no exchangeCode was
 * given, so callers never silently get an arbitrary exchange's listing.
 */
export async function resolveStock(params: { stockId?: string; ticker?: string; exchangeCode?: ExchangeCode }) {
  if (params.stockId) {
    const stock = await prisma.stock.findUnique({ where: { id: params.stockId }, include: { exchange: true } });
    if (!stock) {
      throw new NotFoundError(`Stock with id ${params.stockId} not found`);
    }
    return stock;
  }
  if (!params.ticker) {
    throw new BadRequestError('Either stockId or ticker is required');
  }
  return resolveStockByTicker(params.ticker, params.exchangeCode);
}

async function resolveStockByTicker(ticker: string, exchangeCode?: ExchangeCode) {
  const normalizedTicker = ticker.toUpperCase();
  const where: Record<string, unknown> = { ticker: normalizedTicker };
  if (exchangeCode) where.exchange = { code: exchangeCode };

  const matches = await prisma.stock.findMany({ where, include: { exchange: true } });
  if (matches.length === 0) {
    throw new NotFoundError(`Stock with ticker ${normalizedTicker} not found`);
  }
  if (matches.length > 1) {
    const exchanges = matches.map((m) => m.exchange.code).join(', ');
    throw new BadRequestError(
      `Ticker ${normalizedTicker} exists on multiple exchanges (${exchanges}); specify exchangeCode to disambiguate`
    );
  }
  return matches[0];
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
    await prisma.stock.upsert({
      where: { ticker_exchangeId: { ticker: t.ticker, exchangeId } },
      update: {},
      create: { ticker: t.ticker, name: t.name, sector: t.sector, assetType: t.assetType as AssetType, exchangeId },
    });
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
