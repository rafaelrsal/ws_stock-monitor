import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../middleware/auth';
import { asyncHandler, BadRequestError } from '../utils/errors';
import * as portfolioService from '../services/portfolioService';

const router = Router();
router.use(authMiddleware);

const createSchema = z.object({
  name: z.string().min(1),
  refreshInterval: z.number().int().optional(),
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  refreshInterval: z.number().int().optional(),
});

const stockSchema = z.object({
  ticker: z.string().min(1),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const portfolios = await portfolioService.listPortfoliosForUser(req.user!.sub);
    res.json({ portfolios });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const portfolio = await portfolioService.getPortfolioById(req.params.id, req.user!.sub);
    res.json({ portfolio });
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError(parsed.error.errors[0]?.message ?? 'Invalid input');

    const { name, refreshInterval } = parsed.data;
    if (refreshInterval !== undefined && !portfolioService.isValidRefreshInterval(refreshInterval)) {
      throw new BadRequestError('refreshInterval must be one of: 5, 10, 30, 60, 300 seconds');
    }

    const portfolio = await portfolioService.createPortfolio(req.user!.sub, name, refreshInterval);
    res.status(201).json({ portfolio });
  })
);

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError(parsed.error.errors[0]?.message ?? 'Invalid input');

    if (
      parsed.data.refreshInterval !== undefined &&
      !portfolioService.isValidRefreshInterval(parsed.data.refreshInterval)
    ) {
      throw new BadRequestError('refreshInterval must be one of: 5, 10, 30, 60, 300 seconds');
    }

    const portfolio = await portfolioService.updatePortfolio(req.params.id, req.user!.sub, parsed.data);
    res.json({ portfolio });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    await portfolioService.deletePortfolio(req.params.id, req.user!.sub);
    res.status(204).send();
  })
);

router.post(
  '/:id/stocks',
  asyncHandler(async (req, res) => {
    const parsed = stockSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError(parsed.error.errors[0]?.message ?? 'Invalid input');

    const portfolioStock = await portfolioService.addStockToPortfolio(
      req.params.id,
      req.user!.sub,
      parsed.data.ticker
    );
    res.status(201).json({ portfolioStock });
  })
);

router.delete(
  '/:id/stocks/:ticker',
  asyncHandler(async (req, res) => {
    await portfolioService.removeStockFromPortfolio(req.params.id, req.user!.sub, req.params.ticker);
    res.status(204).send();
  })
);

export default router;
