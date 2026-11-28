import { Request, Response } from 'express';
import { getDatabaseStatus } from '../config/db';

export function getHealth(_req: Request, res: Response): void {
  const dbStatus = getDatabaseStatus();
  res.status(200).json({
    status: 'ok',
    database: dbStatus,
    timestamp: new Date().toISOString(),
  });
}
