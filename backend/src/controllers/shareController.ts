import { randomBytes } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { getAuthUser } from '../middleware/authMiddleware';
import { AppError } from '../middleware/errorHandler';
import { Block } from '../models/Block';
import { IPage, Page } from '../models/Page';
import { User } from '../models/User';
import {
  pageIdParamSchema,
  shareTokenParamSchema,
  updatePageShareSchema,
} from '../validation/schemas';

function generateShareToken(): string {
  return randomBytes(16).toString('hex');
}

async function formatShareSettings(page: IPage) {
  const recipients =
    page.sharedWith && page.sharedWith.length > 0
      ? await User.find(
          { _id: { $in: page.sharedWith } },
          { _id: 1, email: 1, name: 1 }
        ).lean()
      : [];

  return {
    shareMode: page.shareMode ?? 'private',
    shareToken: page.shareToken ?? null,
    sharedWith: recipients.map((u) => ({
      _id: u._id.toString(),
      email: u.email,
      name: u.name,
    })),
  };
}

export async function getPageShareSettings(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { userId } = getAuthUser(req);
    const { id } = pageIdParamSchema.parse(req.params);

    const page = await Page.findOne({ _id: id, userId });
    if (!page) {
      throw new AppError(404, 'PAGE_NOT_FOUND', 'Page not found');
    }

    const settings = await formatShareSettings(page);
    res.status(200).json(settings);
  } catch (err) {
    next(err);
  }
}

export async function updatePageShareSettings(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { userId } = getAuthUser(req);
    const { id } = pageIdParamSchema.parse(req.params);
    const body = updatePageShareSchema.parse(req.body ?? {});

    const page = await Page.findOne({ _id: id, userId });
    if (!page) {
      throw new AppError(404, 'PAGE_NOT_FOUND', 'Page not found');
    }

    if (body.addRecipient) {
      const identifier = body.addRecipient.trim();
      const recipient = Types.ObjectId.isValid(identifier)
        ? await User.findById(identifier, { _id: 1, email: 1, name: 1 }).lean()
        : await User.findOne(
            { email: identifier.toLowerCase() },
            { _id: 1, email: 1, name: 1 }
          ).lean();

      if (!recipient) {
        throw new AppError(
          404,
          'RECIPIENT_NOT_FOUND',
          'No user account found with that email or User ID'
        );
      }

      if (recipient._id.equals(userId)) {
        throw new AppError(
          400,
          'CANNOT_SHARE_WITH_SELF',
          'You already own this page'
        );
      }

      const alreadyShared = (page.sharedWith ?? []).some((uid) =>
        uid.equals(recipient._id)
      );
      if (!alreadyShared) {
        page.sharedWith.push(recipient._id);
      }

      // Automatically promote private pages to restricted when adding a recipient
      if (page.shareMode === 'private' && !body.shareMode) {
        page.shareMode = 'restricted';
      }
    }

    if (body.removeUserId) {
      page.sharedWith = (page.sharedWith ?? []).filter(
        (uid) => uid.toString() !== body.removeUserId
      );
    }

    if (body.shareMode) {
      page.shareMode = body.shareMode;
    }

    if (body.regenerateToken) {
      page.shareToken = generateShareToken();
    } else if (page.shareMode !== 'private' && !page.shareToken) {
      page.shareToken = generateShareToken();
    }

    await page.save();
    const settings = await formatShareSettings(page);
    res.status(200).json(settings);
  } catch (err) {
    next(err);
  }
}

export async function listSharedWithMe(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { userId } = getAuthUser(req);

    const sharedPages = await Page.find({
      sharedWith: userId,
      isArchived: false,
      shareMode: { $in: ['restricted', 'public'] },
    })
      .sort({ updatedAt: -1 })
      .lean();

    const ownerIds = Array.from(
      new Set(sharedPages.map((p) => p.userId.toString()))
    );
    const owners =
      ownerIds.length > 0
        ? await User.find(
            { _id: { $in: ownerIds } },
            { _id: 1, email: 1, name: 1 }
          ).lean()
        : [];
    const ownerById = new Map(owners.map((o) => [o._id.toString(), o]));

    const pages = sharedPages.map((p) => {
      const owner = ownerById.get(p.userId.toString());
      return {
        _id: p._id,
        title: p.title,
        icon: p.icon,
        coverUrl: p.coverUrl,
        shareMode: p.shareMode,
        shareToken: p.shareToken,
        updatedAt: p.updatedAt,
        createdAt: p.createdAt,
        owner: owner
          ? { _id: owner._id.toString(), name: owner.name, email: owner.email }
          : null,
      };
    });

    res.status(200).json({ pages });
  } catch (err) {
    next(err);
  }
}

export async function getSharedPageBlocksById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { userId } = getAuthUser(req);
    const { id } = pageIdParamSchema.parse(req.params);

    const page = await Page.findOne({ _id: id, isArchived: false }).lean();
    if (!page) {
      throw new AppError(404, 'SHARED_PAGE_NOT_FOUND', 'Shared page not found');
    }

    const isOwner = page.userId.equals(userId);
    const isInvited = (page.sharedWith ?? []).some((uid) => uid.equals(userId));

    if (!isOwner && (!isInvited || page.shareMode === 'private')) {
      throw new AppError(
        403,
        'SHARED_ACCESS_DENIED',
        'You do not have view access to this note'
      );
    }

    const [blocks, owner] = await Promise.all([
      Block.find({ pageId: page._id })
        .sort({ order: 1, createdAt: 1 })
        .select('-userId')
        .lean(),
      User.findById(page.userId, { _id: 1, name: 1, email: 1 }).lean(),
    ]);

    res.status(200).json({
      page: {
        _id: page._id,
        title: page.title,
        icon: page.icon,
        coverUrl: page.coverUrl,
        shareMode: page.shareMode,
        shareToken: page.shareToken,
        updatedAt: page.updatedAt,
        createdAt: page.createdAt,
      },
      blocks,
      owner: owner
        ? { _id: owner._id.toString(), name: owner.name, email: owner.email }
        : null,
      permission: isOwner ? 'owner' : 'view',
    });
  } catch (err) {
    next(err);
  }
}

export async function getSharedPageByToken(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { token } = shareTokenParamSchema.parse(req.params);

    const page = await Page.findOne({
      shareToken: token,
      isArchived: false,
    }).lean();

    if (!page || page.shareMode === 'private') {
      throw new AppError(
        404,
        'SHARED_PAGE_NOT_FOUND',
        'Shared note link is invalid or sharing has been disabled'
      );
    }

    let isOwner = false;
    if (page.shareMode === 'restricted') {
      if (!req.user) {
        throw new AppError(
          401,
          'AUTH_REQUIRED_FOR_SHARED_PAGE',
          'Sign in with an invited account to view this shared note'
        );
      }
      isOwner = page.userId.equals(req.user.userId);
      const isInvited = (page.sharedWith ?? []).some((uid) =>
        uid.equals(req.user!.userId)
      );
      if (!isOwner && !isInvited) {
        throw new AppError(
          403,
          'SHARED_ACCESS_DENIED',
          'Your account does not have view access to this shared note'
        );
      }
    } else if (req.user) {
      isOwner = page.userId.equals(req.user.userId);
    }

    const [blocks, owner] = await Promise.all([
      Block.find({ pageId: page._id })
        .sort({ order: 1, createdAt: 1 })
        .select('-userId')
        .lean(),
      User.findById(page.userId, { _id: 1, name: 1, email: 1 }).lean(),
    ]);

    res.status(200).json({
      page: {
        _id: page._id,
        title: page.title,
        icon: page.icon,
        coverUrl: page.coverUrl,
        shareMode: page.shareMode,
        shareToken: page.shareToken,
        updatedAt: page.updatedAt,
        createdAt: page.createdAt,
      },
      blocks,
      owner: owner
        ? { _id: owner._id.toString(), name: owner.name, email: owner.email }
        : null,
      permission: isOwner ? 'owner' : 'view',
    });
  } catch (err) {
    next(err);
  }
}
