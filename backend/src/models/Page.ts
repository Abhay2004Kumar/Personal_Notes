import mongoose, { Document, Schema, Types } from 'mongoose';

export const SHARE_MODES = ['private', 'restricted', 'public'] as const;
export type ShareMode = (typeof SHARE_MODES)[number];

export interface IPage extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  title: string;
  icon: string | null;
  coverUrl: string | null;
  parentPageId: Types.ObjectId | null;
  isArchived: boolean;
  shareMode: ShareMode;
  shareToken?: string | null;
  sharedWith: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const PageSchema = new Schema<IPage>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      default: 'Untitled',
      trim: false,
      maxlength: 500,
    },
    icon: {
      type: String,
      default: '📄',
      maxlength: 64,
    },
    coverUrl: {
      type: String,
      default: null,
      maxlength: 2048,
    },
    parentPageId: {
      type: Schema.Types.ObjectId,
      ref: 'Page',
      default: null,
      index: true,
    },
    isArchived: {
      type: Boolean,
      default: false,
      index: true,
    },
    shareMode: {
      type: String,
      enum: SHARE_MODES,
      default: 'private',
      index: true,
    },
    shareToken: {
      type: String,
      default: undefined,
    },
    sharedWith: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      default: [],
      index: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

PageSchema.index({ userId: 1, isArchived: 1, updatedAt: -1 });
PageSchema.index({ userId: 1, parentPageId: 1, isArchived: 1 });
PageSchema.index({ sharedWith: 1, isArchived: 1, shareMode: 1 });
PageSchema.index(
  { shareToken: 1 },
  {
    unique: true,
    partialFilterExpression: { shareToken: { $type: 'string' } },
  }
);

export const Page = mongoose.model<IPage>('Page', PageSchema);
