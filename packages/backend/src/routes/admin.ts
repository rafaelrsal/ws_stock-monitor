import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';
import { authMiddleware } from '../middleware/auth';
import { adminOnly } from '../middleware/roleGuard';
import { asyncHandler, BadRequestError, NotFoundError } from '../utils/errors';
import { prisma } from '../services/authService';

const router = Router();
router.use(authMiddleware, adminOnly);

const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1),
  role: z.nativeEnum(Role).optional(),
});

const updateUserSchema = z.object({
  name: z.string().min(1).optional(),
  displayName: z.string().min(1).nullable().optional(),
  role: z.nativeEnum(Role).optional(),
  isActive: z.boolean().optional(),
});

const updatePasswordSchema = z.object({
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

function toSafeUser(user: {
  id: string;
  email: string;
  name: string;
  displayName: string | null;
  role: Role;
  isActive: boolean;
  createdAt: Date;
}) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    displayName: user.displayName,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt,
  };
}

router.get(
  '/users',
  asyncHandler(async (_req, res) => {
    const users = await prisma.user.findMany({ orderBy: { createdAt: 'asc' } });
    res.json({ users: users.map(toSafeUser) });
  })
);

router.post(
  '/users',
  asyncHandler(async (req, res) => {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError(parsed.error.errors[0]?.message ?? 'Invalid input');

    const { email, password, name, role } = parsed.data;
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) throw new BadRequestError('A user with this email already exists');

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({ data: { email, name, passwordHash, role: role ?? Role.USER } });
    res.status(201).json({ user: toSafeUser(user) });
  })
);

router.put(
  '/users/:id',
  asyncHandler(async (req, res) => {
    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError(parsed.error.errors[0]?.message ?? 'Invalid input');

    const existing = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new NotFoundError('User not found');

    const user = await prisma.user.update({ where: { id: req.params.id }, data: parsed.data });
    res.json({ user: toSafeUser(user) });
  })
);

router.put(
  '/users/:id/password',
  asyncHandler(async (req, res) => {
    const parsed = updatePasswordSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError(parsed.error.errors[0]?.message ?? 'Invalid input');

    const existing = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new NotFoundError('User not found');

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    await prisma.user.update({ where: { id: req.params.id }, data: { passwordHash } });
    res.status(204).send();
  })
);

router.post(
  '/users/:id/deactivate',
  asyncHandler(async (req, res) => {
    const existing = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new NotFoundError('User not found');

    const user = await prisma.user.update({ where: { id: req.params.id }, data: { isActive: false } });
    res.json({ user: toSafeUser(user) });
  })
);

router.post(
  '/users/:id/activate',
  asyncHandler(async (req, res) => {
    const existing = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new NotFoundError('User not found');

    const user = await prisma.user.update({ where: { id: req.params.id }, data: { isActive: true } });
    res.json({ user: toSafeUser(user) });
  })
);

router.delete(
  '/users/:id',
  asyncHandler(async (req, res) => {
    const existing = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new NotFoundError('User not found');

    await prisma.user.delete({ where: { id: req.params.id } });
    res.status(204).send();
  })
);

export default router;
