import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import jwt, { SignOptions } from 'jsonwebtoken';
import { getEnv } from '../config/env';
import { getAuthUser } from '../middleware/authMiddleware';
import { AppError } from '../middleware/errorHandler';
import { Block } from '../models/Block';
import { Page } from '../models/Page';
import { IUser, User } from '../models/User';
import { loginSchema, registerSchema } from '../validation/schemas';

const BCRYPT_ROUNDS = 12;

function serializeUser(user: Pick<IUser, '_id' | 'email' | 'name' | 'createdAt'>) {
  return {
    _id: user._id.toString(),
    email: user.email,
    name: user.name,
    createdAt: user.createdAt,
  };
}

function signAccessToken(user: Pick<IUser, '_id' | 'email'>): string {
  const env = getEnv();
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  };
  return jwt.sign(
    {
      sub: user._id.toString(),
      email: user.email,
    },
    env.JWT_SECRET,
    options
  );
}

async function seedStarterPageForUser(user: Pick<IUser, '_id' | 'name'>): Promise<void> {
  const page = await Page.create({
    userId: user._id,
    title: `Welcome, ${user.name}`,
    icon: '👋',
  });

  await Block.insertMany([
    {
      _id: randomUUID(),
      userId: user._id,
      pageId: page._id,
      parentId: null,
      type: 'h1',
      properties: { text: 'Your Personal Workspace' },
      children: [],
      order: 0,
    },
    {
      _id: randomUUID(),
      userId: user._id,
      pageId: page._id,
      parentId: null,
      type: 'paragraph',
      properties: {
        text: 'Type "/" to insert headings, lists, to-dos, code blocks, or images. Press Tab to nest blocks.',
      },
      children: [],
      order: 1,
    },
  ]);
}

export async function register(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = registerSchema.parse(req.body ?? {});
    const normalizedEmail = body.email.toLowerCase().trim();

    const existing = await User.exists({ email: normalizedEmail });
    if (existing) {
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(body.password, BCRYPT_ROUNDS);
    const derivedName = body.name?.trim() || normalizedEmail.split('@')[0] || 'User';

    const user = await User.create({
      email: normalizedEmail,
      name: derivedName,
      passwordHash,
    });

    await seedStarterPageForUser(user);

    const token = signAccessToken(user);
    res.status(201).json({
      token,
      user: serializeUser(user),
    });
  } catch (err) {
    next(err);
  }
}

export async function login(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = loginSchema.parse(req.body ?? {});
    const normalizedEmail = body.email.toLowerCase().trim();

    const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
    if (!user) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const valid = await bcrypt.compare(body.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const token = signAccessToken(user);
    res.status(200).json({
      token,
      user: serializeUser(user),
    });
  } catch (err) {
    next(err);
  }
}

export async function getCurrentUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authUser = getAuthUser(req);
    const user = await User.findById(authUser.userId).lean();
    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User account no longer exists');
    }

    res.status(200).json({
      user: serializeUser(user),
    });
  } catch (err) {
    next(err);
  }
}
