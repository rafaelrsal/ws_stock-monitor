import { PrismaClient } from '@prisma/client';
import { ConflictError, ForbiddenError, NotFoundError } from '../utils/errors';
import { getStockByTicker, getCachedQuote, resolveStock } from './stockService';
import type { ExchangeCode } from './marketDataService';

const prisma = new PrismaClient();

const ALLOWED_INTERVALS = [5, 10, 30, 60, 300]; // seconds: 5s, 10s, 30s, 1m, 5m

export function isValidRefreshInterval(seconds: number): boolean {
  return ALLOWED_INTERVALS.includes(seconds);
}

export async function listPortfoliosForUser(userId: string) {
  return prisma.portfolio.findMany({
    where: { userId },
    include: { stocks: { include: { stock: { include: { exchange: true } } } } },
    orderBy: { createdAt: 'asc' },
  });
}

export async function getPortfolioById(portfolioId: string, userId: string) {
  const portfolio = await prisma.portfolio.findUnique({
    where: { id: portfolioId },
    include: { stocks: { include: { stock: { include: { exchange: true } } } } },
  });
  if (!portfolio) {
    throw new NotFoundError('Portfolio not found');
  }
  if (portfolio.userId !== userId) {
    throw new ForbiddenError('You do not have access to this portfolio');
  }
  return portfolio;
}

export async function createPortfolio(userId: string, name: string, refreshInterval = 30) {
  return prisma.portfolio.create({
    data: { name, userId, refreshInterval },
    include: { stocks: { include: { stock: { include: { exchange: true } } } } },
  });
}

export interface CreatePortfolioResult {
  portfolio: Awaited<ReturnType<typeof createPortfolio>>;
  copiedFromName?: string;
  copiedCount?: number;
}

/**
 * Creates a new portfolio and, if copyFromPortfolioId is provided, copies all
 * PortfolioStock entries (including notes and isFavorite) from the source
 * portfolio into the newly created one. The source portfolio must belong to
 * the same user.
 */
export async function createPortfolioWithOptionalCopy(
  userId: string,
  name: string,
  refreshInterval: number | undefined,
  copyFromPortfolioId?: string
): Promise<CreatePortfolioResult> {
  const portfolio = await createPortfolio(userId, name, refreshInterval);

  if (!copyFromPortfolioId) {
    return { portfolio };
  }

  const source = await getPortfolioById(copyFromPortfolioId, userId); // ownership check
  if (source.stocks.length === 0) {
    return { portfolio, copiedFromName: source.name, copiedCount: 0 };
  }

  await prisma.portfolioStock.createMany({
    data: source.stocks.map((ps) => ({
      portfolioId: portfolio.id,
      stockId: ps.stockId,
      notes: ps.notes,
      isFavorite: ps.isFavorite,
      purchasePrice: ps.purchasePrice,
      quantity: ps.quantity,
      purchasedAt: ps.purchasedAt,
    })),
    skipDuplicates: true,
  });

  const updated = await getPortfolioById(portfolio.id, userId);
  return { portfolio: updated, copiedFromName: source.name, copiedCount: source.stocks.length };
}

export async function updatePortfolio(
  portfolioId: string,
  userId: string,
  data: { name?: string; refreshInterval?: number }
) {
  await getPortfolioById(portfolioId, userId); // ownership check
  return prisma.portfolio.update({
    where: { id: portfolioId },
    data,
    include: { stocks: { include: { stock: { include: { exchange: true } } } } },
  });
}

export async function deletePortfolio(portfolioId: string, userId: string) {
  await getPortfolioById(portfolioId, userId); // ownership check
  await prisma.portfolio.delete({ where: { id: portfolioId } });
}

export interface PurchaseInfo {
  purchasePrice?: number | null;
  quantity?: number | null;
  purchasedAt?: string | null;
}

function parsePurchasedAt(value?: string | null): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return date;
}

export interface StockIdentifier {
  ticker?: string;
  stockId?: string;
  exchangeCode?: ExchangeCode;
}

export async function addStockToPortfolio(
  portfolioId: string,
  userId: string,
  identifier: StockIdentifier,
  purchaseInfo: PurchaseInfo = {}
) {
  await getPortfolioById(portfolioId, userId); // ownership check
  const stock = await resolveStock(identifier);

  const existing = await prisma.portfolioStock.findUnique({
    where: { portfolioId_stockId: { portfolioId, stockId: stock.id } },
  });
  if (existing) {
    throw new ConflictError(`${stock.ticker} is already in this portfolio`);
  }

  return prisma.portfolioStock.create({
    data: {
      portfolioId,
      stockId: stock.id,
      purchasePrice: purchaseInfo.purchasePrice ?? undefined,
      quantity: purchaseInfo.quantity ?? undefined,
      purchasedAt: parsePurchasedAt(purchaseInfo.purchasedAt) ?? undefined,
    },
    include: { stock: { include: { exchange: true } } },
  });
}

export async function removeStockFromPortfolio(portfolioId: string, userId: string, ticker: string) {
  await getPortfolioById(portfolioId, userId); // ownership check
  const stock = await getStockByTicker(ticker);

  await prisma.portfolioStock.deleteMany({
    where: { portfolioId, stockId: stock.id },
  });
}

export interface BulkAddResult {
  added: string[];
  alreadyInPortfolio: string[];
  notFound: string[];
}

/** Adds multiple tickers to a portfolio in one pass, skipping duplicates and unknown tickers. */
export async function addStocksBulk(
  portfolioId: string,
  userId: string,
  tickers: string[],
  exchangeCode?: ExchangeCode
): Promise<BulkAddResult> {
  await getPortfolioById(portfolioId, userId); // ownership check

  const result: BulkAddResult = { added: [], alreadyInPortfolio: [], notFound: [] };
  const normalizedTickers = Array.from(new Set(tickers.map((t) => t.trim().toUpperCase()).filter(Boolean)));

  for (const ticker of normalizedTickers) {
    let stock;
    try {
      stock = await resolveStock({ ticker, exchangeCode });
    } catch {
      result.notFound.push(ticker);
      continue;
    }
    const existing = await prisma.portfolioStock.findUnique({
      where: { portfolioId_stockId: { portfolioId, stockId: stock.id } },
    });
    if (existing) {
      result.alreadyInPortfolio.push(ticker);
      continue;
    }
    await prisma.portfolioStock.create({ data: { portfolioId, stockId: stock.id } });
    result.added.push(ticker);
  }

  return result;
}

/** Adds multiple tickers (each with optional purchase info and exchange context) to a portfolio in one pass. */
export async function addStocksBulkWithInfo(
  portfolioId: string,
  userId: string,
  stocks: Array<{ ticker: string; stockId?: string; exchangeCode?: ExchangeCode } & PurchaseInfo>
): Promise<BulkAddResult> {
  await getPortfolioById(portfolioId, userId); // ownership check

  const result: BulkAddResult = { added: [], alreadyInPortfolio: [], notFound: [] };
  const seen = new Set<string>();

  for (const entry of stocks) {
    const ticker = entry.ticker.trim().toUpperCase();
    if (!ticker || seen.has(ticker)) continue;
    seen.add(ticker);

    let stock;
    try {
      stock = await resolveStock({ ticker, stockId: entry.stockId, exchangeCode: entry.exchangeCode });
    } catch {
      result.notFound.push(ticker);
      continue;
    }
    const existing = await prisma.portfolioStock.findUnique({
      where: { portfolioId_stockId: { portfolioId, stockId: stock.id } },
    });
    if (existing) {
      result.alreadyInPortfolio.push(ticker);
      continue;
    }
    await prisma.portfolioStock.create({
      data: {
        portfolioId,
        stockId: stock.id,
        purchasePrice: entry.purchasePrice ?? undefined,
        quantity: entry.quantity ?? undefined,
        purchasedAt: parsePurchasedAt(entry.purchasedAt) ?? undefined,
      },
    });
    result.added.push(ticker);
  }

  return result;
}

/** Removes multiple stocks (by PortfolioStock id or stock id) from a portfolio in one pass. */
export async function removeStocksBulk(portfolioId: string, userId: string, stockIds: string[]): Promise<number> {
  await getPortfolioById(portfolioId, userId); // ownership check
  const { count } = await prisma.portfolioStock.deleteMany({
    where: { portfolioId, stockId: { in: stockIds } },
  });
  return count;
}

/** Updates the notes, favorite flag, and/or purchase info on a single portfolio stock entry. */
export async function updatePortfolioStock(
  portfolioId: string,
  userId: string,
  stockId: string,
  data: { notes?: string | null; isFavorite?: boolean } & PurchaseInfo
) {
  await getPortfolioById(portfolioId, userId); // ownership check

  const portfolioStock = await prisma.portfolioStock.findUnique({
    where: { portfolioId_stockId: { portfolioId, stockId } },
  });
  if (!portfolioStock) {
    throw new NotFoundError('Stock not found in this portfolio');
  }

  const { purchasedAt, ...rest } = data;
  const updateData: Record<string, unknown> = { ...rest };
  const parsedPurchasedAt = parsePurchasedAt(purchasedAt);
  if (parsedPurchasedAt !== undefined) {
    updateData.purchasedAt = parsedPurchasedAt;
  }

  return prisma.portfolioStock.update({
    where: { portfolioId_stockId: { portfolioId, stockId } },
    data: updateData,
    include: { stock: { include: { exchange: true } } },
  });
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** Builds a CSV export of the portfolio's stocks with current cached prices. */
export async function exportPortfolioStocksCsv(portfolioId: string, userId: string): Promise<string> {
  const portfolio = await getPortfolioById(portfolioId, userId);

  const header = [
    'Ticker',
    'Company Name',
    'Sector',
    'Exchange',
    'Date Added',
    'Current Price',
    'Currency',
    'Purchase Price',
    'Quantity',
    'Purchase Date',
    'Total Invested',
    'Current Value',
    'P&L',
    'P&L %',
  ];
  const rows = portfolio.stocks.map((ps) => {
    const quote = getCachedQuote(ps.stock.ticker);
    const currentPrice = quote?.price;
    const totalInvested =
      ps.purchasePrice != null && ps.quantity != null ? ps.purchasePrice * ps.quantity : undefined;
    const currentValue = currentPrice != null && ps.quantity != null ? currentPrice * ps.quantity : undefined;
    const pnl = totalInvested != null && currentValue != null ? currentValue - totalInvested : undefined;
    const pnlPct = pnl != null && totalInvested ? (pnl / totalInvested) * 100 : undefined;
    return [
      ps.stock.ticker,
      ps.stock.name,
      ps.stock.sector ?? '',
      ps.stock.exchange.code,
      ps.addedAt.toISOString(),
      currentPrice != null ? currentPrice.toFixed(2) : '',
      ps.stock.exchange.currency,
      ps.purchasePrice != null ? ps.purchasePrice.toFixed(2) : '',
      ps.quantity != null ? String(ps.quantity) : '',
      ps.purchasedAt ? ps.purchasedAt.toISOString().slice(0, 10) : '',
      totalInvested != null ? totalInvested.toFixed(2) : '',
      currentValue != null ? currentValue.toFixed(2) : '',
      pnl != null ? pnl.toFixed(2) : '',
      pnlPct != null ? pnlPct.toFixed(2) : '',
    ]
      .map(csvEscape)
      .join(',');
  });

  return [header.join(','), ...rows].join('\n');
}
