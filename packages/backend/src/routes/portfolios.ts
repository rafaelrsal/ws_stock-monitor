import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../middleware/auth';
import { asyncHandler, BadRequestError } from '../utils/errors';
import * as portfolioService from '../services/portfolioService';

const router = Router();
router.use(authMiddleware);

const exchangeCodeSchema = z.enum(['B3', 'NYSE', 'NASDAQ']);

const createSchema = z.object({
  name: z.string().min(1),
  refreshInterval: z.number().int().optional(),
  copyFromPortfolioId: z.string().min(1).optional(),
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  refreshInterval: z.number().int().optional(),
});

const purchaseInfoSchema = z.object({
  purchasePrice: z.number().positive().nullable().optional(),
  quantity: z.number().positive().nullable().optional(),
  purchasedAt: z.string().min(1).nullable().optional(),
});

const stockSchema = z.object({
  ticker: z.string().min(1).optional(),
  stockId: z.string().min(1).optional(),
  exchangeCode: exchangeCodeSchema.optional(),
}).merge(purchaseInfoSchema).refine((data) => !!data.ticker || !!data.stockId, {
  message: 'Either ticker or stockId is required',
});

const bulkAddSchema = z.object({
  tickers: z.array(z.string().min(1)).min(1),
  exchangeCode: exchangeCodeSchema.optional(),
});

const bulkAddWithInfoSchema = z.object({
  stocks: z
    .array(
      z
        .object({
          ticker: z.string().min(1),
          stockId: z.string().min(1).optional(),
          exchangeCode: exchangeCodeSchema.optional(),
        })
        .merge(purchaseInfoSchema)
    )
    .min(1),
});

const bulkRemoveSchema = z.object({
  stockIds: z.array(z.string().min(1)).min(1),
});

const patchStockSchema = z.object({
  notes: z.string().max(1000).nullable().optional(),
  isFavorite: z.boolean().optional(),
}).merge(purchaseInfoSchema);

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

    const { name, refreshInterval, copyFromPortfolioId } = parsed.data;
    if (refreshInterval !== undefined && !portfolioService.isValidRefreshInterval(refreshInterval)) {
      throw new BadRequestError('refreshInterval must be one of: 5, 10, 30, 60, 300 seconds');
    }

    const result = await portfolioService.createPortfolioWithOptionalCopy(
      req.user!.sub,
      name,
      refreshInterval,
      copyFromPortfolioId
    );
    res.status(201).json({
      portfolio: result.portfolio,
      copiedFromName: result.copiedFromName,
      copiedCount: result.copiedCount,
    });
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

    const { ticker, stockId, exchangeCode, ...purchaseInfo } = parsed.data;
    const portfolioStock = await portfolioService.addStockToPortfolio(
      req.params.id,
      req.user!.sub,
      { ticker, stockId, exchangeCode },
      purchaseInfo
    );
    res.status(201).json({ portfolioStock });
  })
);

router.post(
  '/:id/stocks/bulk',
  asyncHandler(async (req, res) => {
    const parsed = bulkAddSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError(parsed.error.errors[0]?.message ?? 'Invalid input');

    const result = await portfolioService.addStocksBulk(
      req.params.id,
      req.user!.sub,
      parsed.data.tickers,
      parsed.data.exchangeCode
    );
    res.status(201).json(result);
  })
);

router.post(
  '/:id/stocks/bulk-with-info',
  asyncHandler(async (req, res) => {
    const parsed = bulkAddWithInfoSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError(parsed.error.errors[0]?.message ?? 'Invalid input');

    const result = await portfolioService.addStocksBulkWithInfo(req.params.id, req.user!.sub, parsed.data.stocks);
    res.status(201).json(result);
  })
);

router.delete(
  '/:id/stocks/bulk',
  asyncHandler(async (req, res) => {
    const parsed = bulkRemoveSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError(parsed.error.errors[0]?.message ?? 'Invalid input');

    const removed = await portfolioService.removeStocksBulk(req.params.id, req.user!.sub, parsed.data.stockIds);
    res.json({ removed });
  })
);

router.get(
  '/:id/stocks/export',
  asyncHandler(async (req, res) => {
    const csv = await portfolioService.exportPortfolioStocksCsv(req.params.id, req.user!.sub);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="portfolio-stocks.csv"');
    res.send(csv);
  })
);

router.patch(
  '/:id/stocks/:stockId',
  asyncHandler(async (req, res) => {
    const parsed = patchStockSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError(parsed.error.errors[0]?.message ?? 'Invalid input');

    const portfolioStock = await portfolioService.updatePortfolioStock(
      req.params.id,
      req.user!.sub,
      req.params.stockId,
      parsed.data
    );
    res.json({ portfolioStock });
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
