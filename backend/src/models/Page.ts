import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IPage extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  title: string;
  icon: string | null;
  coverUrl: string | null;
  parentPageId: Types.ObjectId | null;
  isArchived: boolean;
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
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

PageSchema.index({ userId: 1, isArchived: 1, updatedAt: -1 });
PageSchema.index({ userId: 1, parentPageId: 1, isArchived: 1 });

export const Page = mongoose.model<IPage>('Page', PageSchema);
