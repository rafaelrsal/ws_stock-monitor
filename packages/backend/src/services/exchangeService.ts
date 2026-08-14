import { PrismaClient } from '@prisma/client';
import { EXCHANGES } from './marketDataService';
import type { ExchangeCode } from './marketDataService';
import { isMarketOpen } from './marketDataService';
import { NotFoundError } from '../utils/errors';

const prisma = new PrismaClient();

/** Lists all active exchanges, enriched with live market-open status and flag/currency metadata. */
export async function listExchanges() {
  const exchanges = await prisma.stockExchange.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } });
  return exchanges.map((e) => ({
    ...e,
    flag: EXCHANGES[e.code as ExchangeCode]?.flag ?? '',
    currencySymbol: EXCHANGES[e.code as ExchangeCode]?.currencySymbol ?? '',
    isOpen: isMarketOpen(e.code as ExchangeCode),
  }));
}

/** Lists all stocks belonging to a given exchange code (e.g. "B3", "NYSE", "NASDAQ"). */
export async function getStocksForExchange(code: string) {
  const exchange = await prisma.stockExchange.findUnique({ where: { code: code.toUpperCase() as ExchangeCode } });
  if (!exchange) {
    throw new NotFoundError(`Exchange ${code} not found`);
  }
  const stocks = await prisma.stock.findMany({
    where: { exchangeId: exchange.id },
    include: { exchange: true },
    orderBy: { ticker: 'asc' },
  });
  return { exchange, stocks };
}
