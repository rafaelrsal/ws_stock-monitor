import { AssetType, PrismaClient } from '@prisma/client';
import { NotFoundError } from '../utils/errors';
import { ALL_TICKERS, getQuote } from './b3DataService';
import type { StockQuote } from './b3DataService';

const prisma = new PrismaClient();

// Simple in-memory cache for latest prices, keyed by ticker.
// TODO: Replace with Redis (or another shared cache) once running multiple backend instances,
// so all instances see the same latest price and cache invalidation is centralized.
const latestPriceCache = new Map<string, StockQuote>();

export async function listStocks() {
  return prisma.stock.findMany({ orderBy: { ticker: 'asc' } });
}

/** Case-insensitive partial match search on ticker or name, capped to a reasonable page size. Optionally filtered by asset type. */
export async function searchStocks(query: string, assetType?: AssetType) {
  const q = query.trim();
  const where = assetType ? { assetType } : {};
  if (!q) {
    return prisma.stock.findMany({ where, orderBy: { ticker: 'asc' }, take: 20 });
  }
  return prisma.stock.findMany({
    where: {
      ...where,
      OR: [
        { ticker: { contains: q, mode: 'insensitive' } },
        { name: { contains: q, mode: 'insensitive' } },
      ],
    },
    orderBy: { ticker: 'asc' },
    take: 20,
  });
}

export async function getStockByTicker(ticker: string) {
  const stock = await prisma.stock.findUnique({ where: { ticker: ticker.toUpperCase() } });
  if (!stock) {
    throw new NotFoundError(`Stock with ticker ${ticker} not found`);
  }
  return stock;
}

export async function ensureStocksSeeded() {
  for (const t of ALL_TICKERS) {
    await prisma.stock.upsert({
      where: { ticker: t.ticker },
      update: {},
      create: { ticker: t.ticker, name: t.name, sector: t.sector, assetType: t.assetType as AssetType },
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
