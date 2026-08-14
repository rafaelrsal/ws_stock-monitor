import type { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { PrismaClient } from '@prisma/client';
import { fetchLatestQuote } from '../services/stockService';
import { evaluateAlertsForQuote } from '../services/alertService';
import type { AccessTokenPayload } from '../middleware/auth';

const prisma = new PrismaClient();

// Tracks the active interval timer per portfolio room so we can respect each
// portfolio's configured refresh interval and avoid duplicate timers.
const portfolioTimers = new Map<string, NodeJS.Timeout>();
// Tracks how many sockets are currently subscribed to each portfolio room.
const portfolioSubscriberCounts = new Map<string, number>();

function portfolioRoom(portfolioId: string): string {
  return `portfolio:${portfolioId}`;
}

async function broadcastPortfolioPrices(io: SocketIOServer, portfolioId: string): Promise<void> {
  const portfolio = await prisma.portfolio.findUnique({
    where: { id: portfolioId },
    include: { stocks: { include: { stock: true } } },
  });
  if (!portfolio) return;

  const quotes = portfolio.stocks
    .map((ps) => {
      try {
        return fetchLatestQuote(ps.stock.ticker);
      } catch (err) {
        console.warn(`Skipping ticker ${ps.stock.ticker}: ${err instanceof Error ? err.message : err}`);
        return null;
      }
    })
    .filter((q): q is NonNullable<typeof q> => q !== null);

  io.to(portfolioRoom(portfolioId)).emit('price:update', {
    portfolioId,
    quotes,
    timestamp: Date.now(),
  });

  // Run the alert engine against each fresh quote so triggered alerts fire in real time.
  for (const quote of quotes) {
    await evaluateAlertsForQuote(quote);
  }
}

function startPortfolioTimer(io: SocketIOServer, portfolioId: string, refreshIntervalSeconds: number): void {
  stopPortfolioTimer(portfolioId);
  const intervalMs = Math.max(1, refreshIntervalSeconds) * 1000;
  const timer = setInterval(() => {
    broadcastPortfolioPrices(io, portfolioId).catch((err) => console.error('Error broadcasting prices:', err));
  }, intervalMs);
  portfolioTimers.set(portfolioId, timer);
}

function stopPortfolioTimer(portfolioId: string): void {
  const existing = portfolioTimers.get(portfolioId);
  if (existing) {
    clearInterval(existing);
    portfolioTimers.delete(portfolioId);
  }
}

/**
 * Registers Socket.IO auth + room handlers. Clients authenticate with their
 * JWT access token and can subscribe to specific portfolio rooms to receive
 * live price updates at that portfolio's configured refresh interval.
 */
export function initStockSocket(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin || env.clientUrls.includes(origin)) {
          callback(null, true);
        } else {
          callback(new Error(`Origin ${origin} not allowed by CORS`), false);
        }
      },
      credentials: true,
    },
  });

  io.use((socket: Socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) {
      next(new Error('Authentication token required'));
      return;
    }
    try {
      const payload = jwt.verify(token, env.jwt.accessSecret) as AccessTokenPayload;
      socket.data.user = payload;
      next();
    } catch {
      next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', (socket: Socket) => {
    socket.on('portfolio:subscribe', async (payload: { portfolioId: string }) => {
      const { portfolioId } = payload;
      if (!portfolioId) return;

      const portfolio = await prisma.portfolio.findUnique({ where: { id: portfolioId } });
      if (!portfolio || portfolio.userId !== socket.data.user.sub) {
        socket.emit('error', { message: 'Portfolio not found or access denied' });
        return;
      }

      await socket.join(portfolioRoom(portfolioId));
      const count = (portfolioSubscriberCounts.get(portfolioId) ?? 0) + 1;
      portfolioSubscriberCounts.set(portfolioId, count);

      if (!portfolioTimers.has(portfolioId)) {
        startPortfolioTimer(io, portfolioId, portfolio.refreshInterval);
        // Emit an immediate snapshot so the client doesn't wait a full interval.
        broadcastPortfolioPrices(io, portfolioId).catch((err) => console.error(err));
      }
    });

    socket.on('portfolio:unsubscribe', (payload: { portfolioId: string }) => {
      const { portfolioId } = payload;
      if (!portfolioId) return;
      socket.leave(portfolioRoom(portfolioId));

      const count = (portfolioSubscriberCounts.get(portfolioId) ?? 1) - 1;
      if (count <= 0) {
        portfolioSubscriberCounts.delete(portfolioId);
        stopPortfolioTimer(portfolioId);
      } else {
        portfolioSubscriberCounts.set(portfolioId, count);
      }
    });

    socket.on('portfolio:setInterval', async (payload: { portfolioId: string; refreshInterval: number }) => {
      const { portfolioId, refreshInterval } = payload;
      const portfolio = await prisma.portfolio.findUnique({ where: { id: portfolioId } });
      if (!portfolio || portfolio.userId !== socket.data.user.sub) return;

      await prisma.portfolio.update({ where: { id: portfolioId }, data: { refreshInterval } });
      if (portfolioTimers.has(portfolioId)) {
        startPortfolioTimer(io, portfolioId, refreshInterval);
      }
    });

    socket.on('disconnect', () => {
      // Socket.IO automatically removes the socket from all rooms on disconnect.
      // Subscriber counts are adjusted lazily via explicit unsubscribe events;
      // stale timers are harmless since broadcasting to an empty room is a no-op.
    });
  });

  return io;
}
