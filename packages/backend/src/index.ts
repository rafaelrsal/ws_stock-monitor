import express from 'express';
import http from 'http';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import cron from 'node-cron';
import { env } from './config/env';
import { errorHandler } from './utils/errors';
import { ensureStocksSeeded } from './services/stockService';
import { markCloseOfDay } from './services/marketDataService';
import { initStockSocket } from './websocket/stockSocket';

import authRoutes from './routes/auth';
import portfolioRoutes from './routes/portfolios';
import stockRoutes from './routes/stocks';
import alertRoutes from './routes/alerts';
import notificationRoutes from './routes/notifications';
import adminRoutes from './routes/admin';
import exchangeRoutes from './routes/exchanges';

const app = express();
const httpServer = http.createServer(app);

// Support multiple allowed origins (e.g. local dev + the deployed Azure
// Static Web App) via a comma-separated CLIENT_URL env var.
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || env.clientUrls.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      }
    },
    credentials: true,
  })
);
app.use(express.json());
app.use(cookieParser());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/portfolios', portfolioRoutes);
app.use('/api/stocks', stockRoutes);
app.use('/api/alerts', alertRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/exchanges', exchangeRoutes);

// 404 handler for unmatched API routes
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Centralized error handler - must be registered last
app.use(errorHandler);

// Initialize the Socket.IO server for real-time stock price updates
initStockSocket(httpServer);

// Resets each ticker's "previous close" reference at B3 market close (18:00 BRT, Mon-Fri).
cron.schedule('0 18 * * 1-5', () => {
  markCloseOfDay();
  console.log('Marked close of day for all tickers');
});

async function bootstrap(): Promise<void> {
  await ensureStocksSeeded();

  httpServer.listen(env.port, () => {
    console.log(`Stock Monitor backend listening on port ${env.port} [${env.nodeEnv}]`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
