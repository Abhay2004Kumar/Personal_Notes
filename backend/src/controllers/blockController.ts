import { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { getAuthUser } from '../middleware/authMiddleware';
import { AppError } from '../middleware/errorHandler';
import { Block } from '../models/Block';
import { Page } from '../models/Page';
import { cleanupOrphanedImages, ImageAssetRef } from '../services/storage/cleanupImages';
import {
  batchBlocksSchema,
  blockIdParamSchema,
  pageIdParamSchema,
  updateBlockSchema,
} from '../validation/schemas';

async function expandSubtreeBlockIds(
  userId: Types.ObjectId,
  pageId: string,
  seedIds: string[]
): Promise<string[]> {
  if (seedIds.length === 0) return [];

  const pageBlocks = await Block.find(
    { userId, pageId },
    { _id: 1, parentId: 1, children: 1 }
  ).lean();
  const childrenByParent = new Map<string, string[]>();

  for (const b of pageBlocks) {
    if (b.parentId) {
      const list = childrenByParent.get(b.parentId) ?? [];
      list.push(b._id);
      childrenByParent.set(b.parentId, list);
    }
    if (Array.isArray(b.children) && b.children.length > 0) {
      const list = childrenByParent.get(b._id) ?? [];
      for (const childId of b.children) {
        list.push(childId);
      }
      childrenByParent.set(b._id, list);
    }
  }

  const visited = new Set<string>();
  const queue = [...seedIds];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);

    const nextIds = childrenByParent.get(current) ?? [];
    for (const childId of nextIds) {
      if (!visited.has(childId)) {
        queue.push(childId);
      }
    }
  }

  return Array.from(visited);
}

export async function getPageBlocks(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { userId } = getAuthUser(req);
    const { id } = pageIdParamSchema.parse(req.params);
    const page = await Page.findOne({ _id: id, userId }).lean();
    if (!page) {
      throw new AppError(404, 'PAGE_NOT_FOUND', 'Page not found');
    }

    const blocks = await Block.find({ userId, pageId: id })
      .sort({ order: 1, createdAt: 1 })
      .lean();

    res.status(200).json({ page, blocks });
  } catch (err) {
    next(err);
  }
}

export async function batchSyncBlocks(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { userId } = getAuthUser(req);
    const { pageId, upserts, deletes } = batchBlocksSchema.parse(req.body ?? {});

    const pageExists = await Page.exists({ _id: pageId, userId });
    if (!pageExists) {
      throw new AppError(404, 'PAGE_NOT_FOUND', 'Page not found');
    }

    const imageCleanupCandidates: ImageAssetRef[] = [];

    if (deletes.length > 0) {
      const allDeleteIds = await expandSubtreeBlockIds(userId, pageId, deletes);
      if (allDeleteIds.length > 0) {
        const blocksToDelete = await Block.find(
          { userId, pageId, _id: { $in: allDeleteIds } },
          { type: 1, properties: 1 }
        ).lean();

        for (const blk of blocksToDelete) {
          if (blk.properties?.url) {
            imageCleanupCandidates.push({
              url: blk.properties.url,
              publicId: blk.properties.publicId,
            });
          }
        }

        await Block.deleteMany({ userId, pageId, _id: { $in: allDeleteIds } });
        await Block.updateMany(
          { userId, pageId, children: { $in: allDeleteIds } },
          { $pull: { children: { $in: allDeleteIds } } }
        );
      }
    }

    if (upserts.length > 0) {
      const pageObjectId = new Types.ObjectId(pageId);
      const upsertIds = upserts.map((item) => item._id);

      const foreignCollision = await Block.exists({
        _id: { $in: upsertIds },
        $or: [{ userId: { $ne: userId } }, { pageId: { $ne: pageObjectId } }],
      });
      if (foreignCollision) {
        throw new AppError(
          403,
          'BLOCK_OWNERSHIP_CONFLICT',
          'One or more block IDs belong to another page or user'
        );
      }

      const existingBlocks = await Block.find(
        { userId, pageId: pageObjectId, _id: { $in: upsertIds } },
        { _id: 1, type: 1, properties: 1 }
      ).lean();
      const existingById = new Map(existingBlocks.map((b) => [b._id, b]));

      for (const item of upserts) {
        const prev = existingById.get(item._id);
        const prevUrl = prev?.properties?.url;
        if (prevUrl) {
          const nextUrl = item.type === 'image' ? item.properties?.url : undefined;
          if (prevUrl !== nextUrl) {
            imageCleanupCandidates.push({
              url: prevUrl,
              publicId: prev?.properties?.publicId,
            });
          }
        }
      }

      const bulkOps = upserts.map((item) => ({
        updateOne: {
          filter: { _id: item._id, userId },
          update: {
            $set: {
              userId,
              pageId: pageObjectId,
              parentId: item.parentId ?? null,
              type: item.type,
              properties: item.properties,
              children: item.children,
              order: item.order,
            },
          },
          upsert: true,
        },
      }));

      await Block.bulkWrite(bulkOps, { ordered: true });
    }

    const deletedAssets = await cleanupOrphanedImages(imageCleanupCandidates);

    await Page.updateOne({ _id: pageId, userId }, { $currentDate: { updatedAt: true } });

    const blocks = await Block.find({ userId, pageId })
      .sort({ order: 1, createdAt: 1 })
      .lean();

    res.status(200).json({
      blocks,
      deletedAssets,
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function updateBlock(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { userId } = getAuthUser(req);
    const { id } = blockIdParamSchema.parse(req.params);
    const body = updateBlockSchema.parse(req.body ?? {});

    const existing = await Block.findOne({ _id: id, userId }).lean();
    if (!existing) {
      throw new AppError(404, 'BLOCK_NOT_FOUND', 'Block not found');
    }

    const updateFields: Record<string, unknown> = {};
    if (body.parentId !== undefined) updateFields.parentId = body.parentId;
    if (body.type !== undefined) updateFields.type = body.type;
    if (body.children !== undefined) updateFields.children = body.children;
    if (body.order !== undefined) updateFields.order = body.order;
    if (body.properties !== undefined) {
      updateFields.properties = {
        ...(existing.properties ?? {}),
        ...body.properties,
      };
    }

    const block = await Block.findOneAndUpdate(
      { _id: id, userId },
      { $set: updateFields },
      { new: true, runValidators: true }
    ).lean();

    const prevUrl = existing.properties?.url;
    if (prevUrl) {
      const nextUrl = block?.type === 'image' ? block.properties?.url : undefined;
      if (prevUrl !== nextUrl) {
        await cleanupOrphanedImages([
          { url: prevUrl, publicId: existing.properties?.publicId },
        ]);
      }
    }

    await Page.updateOne(
      { _id: existing.pageId, userId },
      { $currentDate: { updatedAt: true } }
    );

    res.status(200).json({ block });
  } catch (err) {
    next(err);
  }
}

export async function deleteBlock(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { userId } = getAuthUser(req);
    const { id } = blockIdParamSchema.parse(req.params);
    const existing = await Block.findOne({ _id: id, userId }).lean();
    if (!existing) {
      throw new AppError(404, 'BLOCK_NOT_FOUND', 'Block not found');
    }

    const pageIdStr = existing.pageId.toString();
    const deletedIds = await expandSubtreeBlockIds(userId, pageIdStr, [id]);

    const blocksToDelete = await Block.find(
      { userId, pageId: existing.pageId, _id: { $in: deletedIds } },
      { properties: 1 }
    ).lean();

    const imageCandidates: ImageAssetRef[] = blocksToDelete
      .filter((b) => Boolean(b.properties?.url))
      .map((b) => ({
        url: b.properties.url,
        publicId: b.properties.publicId,
      }));

    if (existing.parentId) {
      await Block.updateOne(
        { _id: existing.parentId, userId, pageId: existing.pageId },
        { $pull: { children: id } }
      );
    }

    await Block.deleteMany({ userId, pageId: existing.pageId, _id: { $in: deletedIds } });
    const deletedAssets = await cleanupOrphanedImages(imageCandidates);

    await Page.updateOne(
      { _id: existing.pageId, userId },
      { $currentDate: { updatedAt: true } }
    );

    res.status(200).json({ deletedIds, deletedAssets });
  } catch (err) {
    next(err);
  }
}
