import { NextFunction, Request, Response } from 'express';
import { AppError } from '../middleware/errorHandler';
import { getStorageAdapter } from '../services/storage';

export async function uploadImage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.file) {
      throw new AppError(400, 'NO_FILE_UPLOADED', 'Multipart field "file" is required');
    }

    const storage = getStorageAdapter();
    const result = await storage.saveImage({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      size: req.file.size,
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}
