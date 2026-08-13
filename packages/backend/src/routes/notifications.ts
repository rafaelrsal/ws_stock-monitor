import { Router } from 'express';
import { z } from 'zod';
import { NotificationChannel } from '@prisma/client';
import { authMiddleware } from '../middleware/auth';
import { asyncHandler, BadRequestError } from '../utils/errors';
import * as notificationService from '../services/notificationService';

const router = Router();
router.use(authMiddleware);

const upsertSchema = z.object({
  channel: z.nativeEnum(NotificationChannel),
  config: z.record(z.unknown()),
  isActive: z.boolean().optional(),
});

router.get(
  '/channels',
  asyncHandler(async (req, res) => {
    const channels = await notificationService.listChannelsForUser(req.user!.sub);
    res.json({ channels });
  })
);

router.put(
  '/channels',
  asyncHandler(async (req, res) => {
    const parsed = upsertSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError(parsed.error.errors[0]?.message ?? 'Invalid input');

    const { channel, config, isActive } = parsed.data;
    const result = await notificationService.upsertChannel(req.user!.sub, channel, config, isActive);
    res.json({ channel: result });
  })
);

router.delete(
  '/channels/:channel',
  asyncHandler(async (req, res) => {
    const channel = req.params.channel as NotificationChannel;
    if (!Object.values(NotificationChannel).includes(channel)) {
      throw new BadRequestError('Invalid notification channel');
    }
    await notificationService.deleteChannel(req.user!.sub, channel);
    res.status(204).send();
  })
);

router.get(
  '/history',
  asyncHandler(async (req, res) => {
    const history = await notificationService.listNotificationHistory(req.user!.sub);
    res.json({ history });
  })
);

router.get(
  '/log',
  asyncHandler(async (req, res) => {
    const log = await notificationService.listRecentNotificationLog(req.user!.sub, 10);
    res.json({ log });
  })
);

export default router;
