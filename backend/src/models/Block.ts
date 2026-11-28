import { randomUUID } from 'crypto';
import mongoose, { Schema, Types } from 'mongoose';

export const BLOCK_TYPES = [
  'page',
  'paragraph',
  'h1',
  'h2',
  'h3',
  'bulleted_list',
  'numbered_list',
  'to_do',
  'code',
  'quote',
  'divider',
  'image',
] as const;

export type BlockType = (typeof BLOCK_TYPES)[number];

export interface IBlockProperties {
  text?: string;
  checked?: boolean;
  language?: string;
  url?: string;
  publicId?: string;
  alt?: string;
  caption?: string;
  width?: number;
  targetPageId?: string;
}

export interface IBlock {
  _id: string;
  userId: Types.ObjectId;
  pageId: Types.ObjectId;
  parentId: string | null;
  type: BlockType;
  properties: IBlockProperties;
  children: string[];
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

const BlockPropertiesSchema = new Schema<IBlockProperties>(
  {
    text: { type: String, default: '' },
    checked: { type: Boolean, default: undefined },
    language: { type: String, default: undefined },
    url: { type: String, default: undefined },
    publicId: { type: String, default: undefined },
    alt: { type: String, default: undefined },
    caption: { type: String, default: undefined },
    width: { type: Number, default: undefined },
    targetPageId: { type: String, default: undefined },
  },
  { _id: false, strict: false }
);

const BlockSchema = new Schema<IBlock>(
  {
    _id: {
      type: String,
      default: () => randomUUID(),
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    pageId: {
      type: Schema.Types.ObjectId,
      ref: 'Page',
      required: true,
      index: true,
    },
    parentId: {
      type: String,
      default: null,
      index: true,
    },
    type: {
      type: String,
      enum: BLOCK_TYPES,
      required: true,
      default: 'paragraph',
    },
    properties: {
      type: BlockPropertiesSchema,
      default: () => ({ text: '' }),
    },
    children: {
      type: [String],
      default: [],
    },
    order: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    _id: false,
  }
);

BlockSchema.index({ userId: 1, pageId: 1, parentId: 1, order: 1 });

export const Block = mongoose.model<IBlock>('Block', BlockSchema);
