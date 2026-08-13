import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { PrismaClient, type Role, type User } from '@prisma/client';
import { env } from '../config/env';
import { BadRequestError, ConflictError, UnauthorizedError } from '../utils/errors';
import type { AccessTokenPayload } from '../middleware/auth';

const prisma = new PrismaClient();

const SALT_ROUNDS = 10;

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  displayName: string | null;
  role: Role;
  isActive: boolean;
  createdAt: Date;
}

function toSafeUser(user: User): SafeUser {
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

function signAccessToken(user: User): string {
  const payload: AccessTokenPayload = { sub: user.id, email: user.email, role: user.role };
  return jwt.sign(payload, env.jwt.accessSecret, { expiresIn: env.jwt.accessExpiresIn } as jwt.SignOptions);
}

function refreshExpiryDate(): Date {
  // Supports formats like "7d", "15m", "1h" via simple parsing; defaults to 7 days.
  const match = /^(\d+)([smhd])$/.exec(env.jwt.refreshExpiresIn);
  const now = Date.now();
  if (!match) return new Date(now + 7 * 24 * 60 * 60 * 1000);
  const value = parseInt(match[1], 10);
  const unit = match[2];
  const multipliers: Record<string, number> = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return new Date(now + value * multipliers[unit]);
}

async function issueRefreshToken(userId: string): Promise<string> {
  const token = uuidv4() + '.' + uuidv4();
  await prisma.refreshToken.create({
    data: {
      token,
      userId,
      expiresAt: refreshExpiryDate(),
    },
  });
  return token;
}

export async function register(email: string, password: string, name: string): Promise<{ user: SafeUser; tokens: AuthTokens }> {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new ConflictError('An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const user = await prisma.user.create({
    data: { email, name, passwordHash },
  });

  const accessToken = signAccessToken(user);
  const refreshToken = await issueRefreshToken(user.id);

  return { user: toSafeUser(user), tokens: { accessToken, refreshToken } };
}

export async function login(email: string, password: string): Promise<{ user: SafeUser; tokens: AuthTokens }> {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    throw new UnauthorizedError('Invalid email or password');
  }
  if (!user.isActive) {
    throw new UnauthorizedError('This account has been deactivated');
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    throw new UnauthorizedError('Invalid email or password');
  }

  const accessToken = signAccessToken(user);
  const refreshToken = await issueRefreshToken(user.id);

  return { user: toSafeUser(user), tokens: { accessToken, refreshToken } };
}

export async function refresh(refreshToken: string): Promise<AuthTokens> {
  if (!refreshToken) {
    throw new BadRequestError('Refresh token is required');
  }

  const stored = await prisma.refreshToken.findUnique({ where: { token: refreshToken } });
  if (!stored) {
    throw new UnauthorizedError('Invalid refresh token');
  }
  if (stored.expiresAt < new Date()) {
    await prisma.refreshToken.delete({ where: { id: stored.id } }).catch(() => undefined);
    throw new UnauthorizedError('Refresh token has expired');
  }

  const user = await prisma.user.findUnique({ where: { id: stored.userId } });
  if (!user || !user.isActive) {
    throw new UnauthorizedError('User account is no longer valid');
  }

  // Rotate refresh token: delete old, issue new
  await prisma.refreshToken.delete({ where: { id: stored.id } });
  const newRefreshToken = await issueRefreshToken(user.id);
  const accessToken = signAccessToken(user);

  return { accessToken, refreshToken: newRefreshToken };
}

export async function logout(refreshToken: string): Promise<void> {
  if (!refreshToken) return;
  await prisma.refreshToken.deleteMany({ where: { token: refreshToken } });
}

export async function getUserById(userId: string): Promise<SafeUser | null> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  return user ? toSafeUser(user) : null;
}

export async function updateProfile(userId: string, displayName: string): Promise<SafeUser> {
  const user = await prisma.user.update({ where: { id: userId }, data: { displayName } });
  return toSafeUser(user);
}

export { prisma };
