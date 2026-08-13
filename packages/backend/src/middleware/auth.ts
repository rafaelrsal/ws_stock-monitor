import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';
import { UnauthorizedError } from '../utils/errors';
import type { Role } from '@prisma/client';

export interface AccessTokenPayload {
  sub: string; // user id
  email: string;
  role: Role;
}

// Augment Express Request with the authenticated user
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AccessTokenPayload;
    }
  }
}

/**
 * Verifies the Bearer access token on the Authorization header and attaches
 * the decoded payload to req.user. Rejects with 401 if missing/invalid/expired.
 */
export function authMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;

  if (!header || !header.startsWith('Bearer ')) {
    throw new UnauthorizedError('Missing or malformed Authorization header');
  }

  const token = header.slice('Bearer '.length);

  try {
    const payload = jwt.verify(token, env.jwt.accessSecret) as AccessTokenPayload;
    req.user = payload;
    next();
  } catch (err) {
    throw new UnauthorizedError('Invalid or expired access token');
  }
}

/**
 * Optional auth: attaches req.user if a valid token is present, but does not
 * reject the request when the token is missing or invalid.
 */
export function optionalAuthMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length);
    try {
      req.user = jwt.verify(token, env.jwt.accessSecret) as AccessTokenPayload;
    } catch {
      // ignore invalid token for optional auth
    }
  }
  next();
}
