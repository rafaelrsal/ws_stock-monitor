import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import { asyncHandler } from '../utils/errors';
import * as exchangeService from '../services/exchangeService';

const router = Router();
router.use(authMiddleware);

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const exchanges = await exchangeService.listExchanges();
    res.json({ exchanges });
  })
);

router.get(
  '/:code/stocks',
  asyncHandler(async (req, res) => {
    const result = await exchangeService.getStocksForExchange(req.params.code);
    res.json(result);
  })
);

export default router;
