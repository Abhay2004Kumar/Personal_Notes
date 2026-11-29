import mongoose from 'mongoose';
import { z } from 'zod';
import { BLOCK_TYPES } from '../models/Block';
import { SHARE_MODES } from '../models/Page';

const objectIdSchema = z
  .string()
  .refine((val) => mongoose.Types.ObjectId.isValid(val), 'Invalid ObjectId');

export const registerSchema = z.object({
  email: z.string().trim().email('Valid email address is required').max(320),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters')
    .max(128, 'Password must be at most 128 characters'),
  name: z.string().trim().min(1).max(120).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required').max(320),
  password: z.string().min(1, 'Password is required').max(128),
});

export const pageIdParamSchema = z.object({
  id: objectIdSchema,
});

export const blockIdParamSchema = z.object({
  id: z.string().min(1, 'Block id is required').max(128),
});

export const listPagesQuerySchema = z.object({
  includeArchived: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  search: z.string().trim().max(200).optional(),
});

export const createPageSchema = z.object({
  title: z.string().max(500).optional(),
  icon: z.string().max(64).nullable().optional(),
  coverUrl: z.string().max(2048).nullable().optional(),
  parentPageId: objectIdSchema.nullable().optional(),
});

export const updatePageSchema = z
  .object({
    title: z.string().max(500).optional(),
    icon: z.string().max(64).nullable().optional(),
    coverUrl: z.string().max(2048).nullable().optional(),
    parentPageId: objectIdSchema.nullable().optional(),
    isArchived: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const deletePageQuerySchema = z.object({
  permanent: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const blockPropertiesSchema = z
  .object({
    text: z.string().max(100_000).optional(),
    checked: z.boolean().optional(),
    language: z.string().max(64).optional(),
    url: z.string().max(2048).optional(),
    publicId: z.string().max(512).optional(),
    alt: z.string().max(500).optional(),
    caption: z.string().max(2000).optional(),
    width: z.number().min(10).max(2000).optional(),
    targetPageId: z.string().max(128).optional(),
  })
  .passthrough();

export const batchBlockUpsertSchema = z.object({
  _id: z.string().min(1).max(128),
  parentId: z.string().min(1).max(128).nullable().optional(),
  type: z.enum(BLOCK_TYPES),
  properties: blockPropertiesSchema.default({ text: '' }),
  children: z.array(z.string().min(1).max(128)).default([]),
  order: z.number().int().min(0),
});

export const batchBlocksSchema = z.object({
  pageId: objectIdSchema,
  upserts: z.array(batchBlockUpsertSchema).max(500).default([]),
  deletes: z.array(z.string().min(1).max(128)).max(500).default([]),
});

export const updateBlockSchema = z
  .object({
    parentId: z.string().min(1).max(128).nullable().optional(),
    type: z.enum(BLOCK_TYPES).optional(),
    properties: blockPropertiesSchema.optional(),
    children: z.array(z.string().min(1).max(128)).optional(),
    order: z.number().int().min(0).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const shareTokenParamSchema = z.object({
  token: z.string().trim().min(8).max(128),
});

export const updatePageShareSchema = z
  .object({
    shareMode: z.enum(SHARE_MODES).optional(),
    addRecipient: z.string().trim().min(1).max(320).optional(),
    removeUserId: objectIdSchema.optional(),
    regenerateToken: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one share update field must be provided',
  });
