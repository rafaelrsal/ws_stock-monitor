import { PrismaClient } from '@prisma/client';
import { ConflictError, ForbiddenError, NotFoundError } from '../utils/errors';
import { getStockByTicker } from './stockService';

const prisma = new PrismaClient();

const ALLOWED_INTERVALS = [5, 10, 30, 60, 300]; // seconds: 5s, 10s, 30s, 1m, 5m

export function isValidRefreshInterval(seconds: number): boolean {
  return ALLOWED_INTERVALS.includes(seconds);
}

export async function listPortfoliosForUser(userId: string) {
  return prisma.portfolio.findMany({
    where: { userId },
    include: { stocks: { include: { stock: true } } },
    orderBy: { createdAt: 'asc' },
  });
}

export async function getPortfolioById(portfolioId: string, userId: string) {
  const portfolio = await prisma.portfolio.findUnique({
    where: { id: portfolioId },
    include: { stocks: { include: { stock: true } } },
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
    include: { stocks: { include: { stock: true } } },
  });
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
    include: { stocks: { include: { stock: true } } },
  });
}

export async function deletePortfolio(portfolioId: string, userId: string) {
  await getPortfolioById(portfolioId, userId); // ownership check
  await prisma.portfolio.delete({ where: { id: portfolioId } });
}

export async function addStockToPortfolio(portfolioId: string, userId: string, ticker: string) {
  await getPortfolioById(portfolioId, userId); // ownership check
  const stock = await getStockByTicker(ticker);

  const existing = await prisma.portfolioStock.findUnique({
    where: { portfolioId_stockId: { portfolioId, stockId: stock.id } },
  });
  if (existing) {
    throw new ConflictError(`${stock.ticker} is already in this portfolio`);
  }

  return prisma.portfolioStock.create({
    data: { portfolioId, stockId: stock.id },
    include: { stock: true },
  });
}

export async function removeStockFromPortfolio(portfolioId: string, userId: string, ticker: string) {
  await getPortfolioById(portfolioId, userId); // ownership check
  const stock = await getStockByTicker(ticker);

  await prisma.portfolioStock.deleteMany({
    where: { portfolioId, stockId: stock.id },
  });
}
