import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { FilterQuery, Types } from 'mongoose';
import { getAuthUser } from '../middleware/authMiddleware';
import { AppError } from '../middleware/errorHandler';
import { Block } from '../models/Block';
import { IPage, Page } from '../models/Page';
import { cleanupOrphanedImages, ImageAssetRef } from '../services/storage/cleanupImages';
import {
  createPageSchema,
  deletePageQuerySchema,
  listPagesQuerySchema,
  pageIdParamSchema,
  updatePageSchema,
} from '../validation/schemas';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function collectDescendantPageIds(
  userId: Types.ObjectId,
  rootId: Types.ObjectId
): Promise<Types.ObjectId[]> {
  const visited = new Set<string>([rootId.toString()]);
  const queue: Types.ObjectId[] = [rootId];
  const result: Types.ObjectId[] = [rootId];

  while (queue.length > 0) {
    const batch = queue.splice(0, queue.length);
    const children = await Page.find(
      { userId, parentPageId: { $in: batch } },
      { _id: 1 }
    ).lean();

    for (const child of children) {
      const idStr = child._id.toString();
      if (!visited.has(idStr)) {
        visited.add(idStr);
        result.push(child._id);
        queue.push(child._id);
      }
    }
  }

  return result;
}

export async function listPages(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { userId } = getAuthUser(req);
    const query = listPagesQuerySchema.parse(req.query);
    const filter: FilterQuery<IPage> = { userId };

    if (!query.includeArchived) {
      filter.isArchived = false;
    }

    if (query.search && query.search.length > 0) {
      filter.title = { $regex: escapeRegex(query.search), $options: 'i' };
    }

    const pages = await Page.find(filter).sort({ updatedAt: -1, createdAt: -1 }).lean();
    res.status(200).json({ pages });
  } catch (err) {
    next(err);
  }
}

export async function createPage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { userId } = getAuthUser(req);
    const body = createPageSchema.parse(req.body ?? {});

    if (body.parentPageId) {
      const parentExists = await Page.exists({ _id: body.parentPageId, userId });
      if (!parentExists) {
        throw new AppError(404, 'PARENT_PAGE_NOT_FOUND', 'Parent page does not exist');
      }
    }

    const page = await Page.create({
      userId,
      title: body.title ?? 'Untitled',
      icon: body.icon === undefined ? '📄' : body.icon,
      coverUrl: body.coverUrl ?? null,
      parentPageId: body.parentPageId ?? null,
      isArchived: false,
    });

    const initialBlock = await Block.create({
      _id: randomUUID(),
      userId,
      pageId: page._id,
      parentId: null,
      type: 'paragraph',
      properties: { text: '' },
      children: [],
      order: 0,
    });

    res.status(201).json({
      page: page.toObject(),
      blocks: [initialBlock.toObject()],
    });
  } catch (err) {
    next(err);
  }
}

export async function updatePage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { userId } = getAuthUser(req);
    const { id } = pageIdParamSchema.parse(req.params);
    const body = updatePageSchema.parse(req.body ?? {});

    if (body.parentPageId && body.parentPageId === id) {
      throw new AppError(400, 'INVALID_PARENT_PAGE', 'A page cannot be its own parent');
    }

    if (body.parentPageId) {
      const parentExists = await Page.exists({ _id: body.parentPageId, userId });
      if (!parentExists) {
        throw new AppError(404, 'PARENT_PAGE_NOT_FOUND', 'Parent page does not exist');
      }
    }

    const existing = await Page.findOne({ _id: id, userId }).lean();
    if (!existing) {
      throw new AppError(404, 'PAGE_NOT_FOUND', 'Page not found');
    }

    const page = await Page.findOneAndUpdate(
      { _id: id, userId },
      { $set: body },
      { new: true, runValidators: true }
    ).lean();

    if (
      body.coverUrl !== undefined &&
      existing.coverUrl &&
      existing.coverUrl !== body.coverUrl
    ) {
      await cleanupOrphanedImages([{ url: existing.coverUrl }]);
    }

    res.status(200).json({ page });
  } catch (err) {
    next(err);
  }
}

export async function deletePage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { userId } = getAuthUser(req);
    const { id } = pageIdParamSchema.parse(req.params);
    const { permanent } = deletePageQuerySchema.parse(req.query);

    const existing = await Page.findOne({ _id: id, userId }).lean();
    if (!existing) {
      throw new AppError(404, 'PAGE_NOT_FOUND', 'Page not found');
    }

    const targetIds = await collectDescendantPageIds(userId, existing._id);

    if (permanent) {
      const [pagesToDelete, blocksToDelete] = await Promise.all([
        Page.find({ userId, _id: { $in: targetIds } }, { coverUrl: 1 }).lean(),
        Block.find({ userId, pageId: { $in: targetIds } }, { properties: 1 }).lean(),
      ]);

      const imageCandidates: ImageAssetRef[] = [];
      for (const p of pagesToDelete) {
        if (p.coverUrl) imageCandidates.push({ url: p.coverUrl });
      }
      for (const b of blocksToDelete) {
        if (b.properties?.url) {
          imageCandidates.push({
            url: b.properties.url,
            publicId: b.properties.publicId,
          });
        }
      }

      await Block.deleteMany({ userId, pageId: { $in: targetIds } });
      await Page.deleteMany({ userId, _id: { $in: targetIds } });
      const deletedAssets = await cleanupOrphanedImages(imageCandidates);

      res.status(200).json({
        deleted: true,
        deletedPageIds: targetIds.map((oid) => oid.toString()),
        deletedAssets,
      });
      return;
    }

    await Page.updateMany(
      { userId, _id: { $in: targetIds } },
      { $set: { isArchived: true } }
    );
    const updatedPage = await Page.findOne({ _id: id, userId }).lean();

    res.status(200).json({
      deleted: false,
      page: updatedPage,
      archivedPageIds: targetIds.map((oid) => oid.toString()),
    });
  } catch (err) {
    next(err);
  }
}
