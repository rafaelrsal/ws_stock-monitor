import { Router } from 'express';
import { AssetType } from '@prisma/client';
import { authMiddleware } from '../middleware/auth';
import { asyncHandler } from '../utils/errors';
import * as stockService from '../services/stockService';
import { EXCHANGES } from '../services/marketDataService';
import type { ExchangeCode } from '../services/marketDataService';

const router = Router();
router.use(authMiddleware);

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const stocks = await stockService.listStocks();
    res.json({ stocks });
  })
);

router.get(
  '/search',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const assetTypeParam = typeof req.query.assetType === 'string' ? req.query.assetType.toUpperCase() : undefined;
    const assetType =
      assetTypeParam && Object.values(AssetType).includes(assetTypeParam as AssetType)
        ? (assetTypeParam as AssetType)
        : undefined;
    const exchangeParam = typeof req.query.exchange === 'string' ? req.query.exchange.toUpperCase() : undefined;
    const exchange =
      exchangeParam && Object.keys(EXCHANGES).includes(exchangeParam) ? (exchangeParam as ExchangeCode) : undefined;
    const stocks = await stockService.searchStocks(q, assetType, exchange);
    res.json({ stocks });
  })
);

router.get(
  '/:ticker',
  asyncHandler(async (req, res) => {
    const stock = await stockService.getStockByTicker(req.params.ticker);
    const quote = stockService.getCachedQuote(req.params.ticker) ?? stockService.fetchLatestQuote(req.params.ticker);
    res.json({ stock, quote });
  })
);

router.get(
  '/:ticker/quote',
  asyncHandler(async (req, res) => {
    const quote = stockService.getCachedQuote(req.params.ticker) ?? stockService.fetchLatestQuote(req.params.ticker);
    res.json({ quote });
  })
);

export default router;
