import { AlertStatus, PrismaClient, Role } from '@prisma/client';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors';
import { getStockByTicker } from './stockService';
import type { StockQuote } from './marketDataService';
import { sendAlertNotification } from './notificationService';

const prisma = new PrismaClient();

// Max number of ACTIVE alerts allowed per role. ADMIN has no limit (undefined = unlimited).
const ALERT_LIMITS_BY_ROLE: Record<Role, number | undefined> = {
  [Role.USER]: 5,
  [Role.USER_PREMIUM_P1]: 50,
  [Role.ADMIN]: undefined,
};

export function getAlertLimitForRole(role: Role): number | undefined {
  return ALERT_LIMITS_BY_ROLE[role];
}

export async function listAlertsForUser(userId: string) {
  return prisma.alert.findMany({
    where: { userId },
    include: { stock: { include: { exchange: true } } },
    orderBy: { createdAt: 'desc' },
  });
}

async function getAlertOwned(alertId: string, userId: string) {
  const alert = await prisma.alert.findUnique({ where: { id: alertId } });
  if (!alert) throw new NotFoundError('Alert not found');
  if (alert.userId !== userId) throw new ForbiddenError('You do not have access to this alert');
  return alert;
}

export async function createAlert(
  userId: string,
  role: Role,
  ticker: string,
  upperLimit?: number,
  lowerLimit?: number
) {
  const limit = getAlertLimitForRole(role);
  if (limit !== undefined) {
    const activeCount = await prisma.alert.count({ where: { userId, status: AlertStatus.ACTIVE } });
    if (activeCount >= limit) {
      throw new BadRequestError(
        `Alert limit reached: your plan allows a maximum of ${limit} active alerts`
      );
    }
  }

  const stock = await getStockByTicker(ticker);
  return prisma.alert.create({
    data: { userId, stockId: stock.id, upperLimit, lowerLimit },
    include: { stock: { include: { exchange: true } } },
  });
}

export async function updateAlert(
  alertId: string,
  userId: string,
  data: { upperLimit?: number | null; lowerLimit?: number | null; status?: AlertStatus }
) {
  await getAlertOwned(alertId, userId);
  return prisma.alert.update({
    where: { id: alertId },
    data,
    include: { stock: { include: { exchange: true } } },
  });
}

export async function dismissAlert(alertId: string, userId: string) {
  await getAlertOwned(alertId, userId);
  return prisma.alert.update({
    where: { id: alertId },
    data: { status: AlertStatus.DISMISSED },
    include: { stock: { include: { exchange: true } } },
  });
}

export async function deleteAlert(alertId: string, userId: string) {
  await getAlertOwned(alertId, userId);
  await prisma.alert.delete({ where: { id: alertId } });
}

/**
 * Alert engine: evaluates all ACTIVE alerts for a stock against a fresh quote.
 * Triggers alerts that cross their configured thresholds and dispatches
 * notifications through the configured channels for the affected user.
 */
export async function evaluateAlertsForQuote(quote: StockQuote): Promise<void> {
  const stock = await prisma.stock.findFirst({ where: { ticker: quote.ticker } });
  if (!stock) return;

  const activeAlerts = await prisma.alert.findMany({
    where: { stockId: stock.id, status: AlertStatus.ACTIVE },
  });

  for (const alert of activeAlerts) {
    const breachedUpper = alert.upperLimit != null && quote.price >= alert.upperLimit;
    const breachedLower = alert.lowerLimit != null && quote.price <= alert.lowerLimit;

    if (breachedUpper || breachedLower) {
      const updated = await prisma.alert.update({
        where: { id: alert.id },
        data: { status: AlertStatus.TRIGGERED, triggeredAt: new Date() },
      });

      const direction = breachedUpper ? 'reached or exceeded upper limit' : 'reached or fell below lower limit';
      const message = `${quote.ticker} ${direction}: current price R$${quote.price.toFixed(2)}`;

      await sendAlertNotification(updated.userId, updated.id, message);
    }
  }
}
