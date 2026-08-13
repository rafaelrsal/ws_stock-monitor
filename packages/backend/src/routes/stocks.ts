import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import { asyncHandler } from '../utils/errors';
import * as stockService from '../services/stockService';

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
    const stocks = await stockService.searchStocks(q);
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
