import type { Request, Response, NextFunction } from 'express';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';
import type { Role } from '@prisma/client';

/**
 * Restricts access to users whose role is included in `roles`.
 * Must run after authMiddleware so req.user is populated.
 */
export function roleGuard(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required');
    }
    if (!roles.includes(req.user.role)) {
      throw new ForbiddenError('Insufficient permissions for this action');
    }
    next();
  };
}

export const adminOnly = roleGuard('ADMIN');
