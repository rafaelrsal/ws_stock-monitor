import { Router } from 'express';
import { z } from 'zod';
import { AlertStatus } from '@prisma/client';
import { authMiddleware } from '../middleware/auth';
import { asyncHandler, BadRequestError } from '../utils/errors';
import * as alertService from '../services/alertService';

const router = Router();
router.use(authMiddleware);

const createSchema = z.object({
  ticker: z.string().min(1),
  upperLimit: z.number().positive().optional(),
  lowerLimit: z.number().positive().optional(),
});

const updateSchema = z.object({
  upperLimit: z.number().positive().nullable().optional(),
  lowerLimit: z.number().positive().nullable().optional(),
  status: z.nativeEnum(AlertStatus).optional(),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const alerts = await alertService.listAlertsForUser(req.user!.sub);
    res.json({ alerts });
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError(parsed.error.errors[0]?.message ?? 'Invalid input');

    const { ticker, upperLimit, lowerLimit } = parsed.data;
    if (upperLimit === undefined && lowerLimit === undefined) {
      throw new BadRequestError('At least one of upperLimit or lowerLimit is required');
    }

    const alert = await alertService.createAlert(req.user!.sub, req.user!.role, ticker, upperLimit, lowerLimit);
    res.status(201).json({ alert });
  })
);

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError(parsed.error.errors[0]?.message ?? 'Invalid input');

    const alert = await alertService.updateAlert(req.params.id, req.user!.sub, parsed.data);
    res.json({ alert });
  })
);

router.post(
  '/:id/dismiss',
  asyncHandler(async (req, res) => {
    const alert = await alertService.dismissAlert(req.params.id, req.user!.sub);
    res.json({ alert });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    await alertService.deleteAlert(req.params.id, req.user!.sub);
    res.status(204).send();
  })
);

export default router;
