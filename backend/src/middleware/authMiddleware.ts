import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { getEnv } from '../config/env';
import { AppError } from './errorHandler';

export interface AuthenticatedUser {
  userId: Types.ObjectId;
  userIdStr: string;
  email: string;
}

interface JwtTokenPayload {
  sub?: string;
  email?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(new AppError(401, 'UNAUTHORIZED', 'Authentication token is required'));
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next(new AppError(401, 'UNAUTHORIZED', 'Authentication token is required'));
    return;
  }

  try {
    const env = getEnv();
    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtTokenPayload;

    if (!decoded.sub || !decoded.email || !Types.ObjectId.isValid(decoded.sub)) {
      next(new AppError(401, 'INVALID_TOKEN', 'Invalid authentication token'));
      return;
    }

    req.user = {
      userId: new Types.ObjectId(decoded.sub),
      userIdStr: decoded.sub,
      email: decoded.email,
    };
    next();
  } catch {
    next(new AppError(401, 'INVALID_TOKEN', 'Invalid or expired authentication token'));
  }
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next();
    return;
  }

  try {
    const env = getEnv();
    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtTokenPayload;
    if (decoded.sub && decoded.email && Types.ObjectId.isValid(decoded.sub)) {
      req.user = {
        userId: new Types.ObjectId(decoded.sub),
        userIdStr: decoded.sub,
        email: decoded.email,
      };
    }
  } catch {
    // Ignore invalid optional tokens; downstream checks decide if auth is required
  }
  next();
}

export function getAuthUser(req: Request): AuthenticatedUser {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  return req.user;
}
