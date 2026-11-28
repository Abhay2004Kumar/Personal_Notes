'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Link2, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { resolveMediaUrl } from '@/lib/api';
import type { BlockItem, BlockProperties } from '@/types/notion';

export interface UploadedImagePayload {
  url: string;
  publicId?: string;
}

interface ImageBlockProps {
  block: BlockItem;
  autoOpenPicker?: boolean;
  onPickerOpened?: () => void;
  onUploadFile: (file: File) => Promise<UploadedImagePayload>;
  onUpdateProperties: (updates: Partial<BlockProperties>, immediate?: boolean) => void;
  onDelete: () => void;
}

export function ImageBlock({
  block,
  autoOpenPicker,
  onPickerOpened,
  onUploadFile,
  onUpdateProperties,
  onDelete,
}: ImageBlockProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    if (autoOpenPicker && !block.properties.url) {
      fileInputRef.current?.click();
      onPickerOpened?.();
    }
  }, [autoOpenPicker, block.properties.url, onPickerOpened]);

  const handleFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setUploadError('Please select a valid image file (PNG, JPEG, WEBP, GIF).');
      return;
    }

    setUploadError(null);
    setUploading(true);
    try {
      const uploaded = await onUploadFile(file);
      onUpdateProperties(
        {
          url: uploaded.url,
          publicId: uploaded.publicId,
          alt: block.properties.alt || file.name.replace(/\.[^.]+$/, ''),
          width: block.properties.width ?? 100,
        },
        true
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    const file = e.dataTransfer.files?.[0];
    if (file) {
      await handleFile(file);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    const file = e.clipboardData.files?.[0];
    if (file && file.type.startsWith('image/')) {
      e.preventDefault();
      await handleFile(file);
    }
  };

  const widthPercent =
    typeof block.properties.width === 'number'
      ? Math.min(100, Math.max(25, block.properties.width))
      : 100;

  return (
    <div className="my-1.5 w-full" onPaste={(e) => void handlePaste(e)}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
          e.target.value = '';
        }}
      />

      {!block.properties.url ? (
        <div
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('Files')) {
              e.preventDefault();
              setDragActive(true);
            }
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => void handleDrop(e)}
          className={`flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
            dragActive
              ? 'border-ring bg-accent/60'
              : 'border-border bg-secondary/40 hover:bg-secondary/60'
          }`}
        >
          {uploading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Uploading image to cloud storage...
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlus className="h-4 w-4" />
                  Upload Image
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowUrlInput((prev) => !prev)}
                >
                  <Link2 className="h-4 w-4" />
                  Embed URL
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Or drag &amp; drop / paste an image from your clipboard
              </p>

              {showUrlInput && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = urlInput.trim();
                    if (trimmed) {
                      onUpdateProperties({ url: trimmed, width: 100 }, true);
                      setUrlInput('');
                    }
                  }}
                  className="mt-1 flex w-full max-w-sm gap-1.5"
                >
                  <Input
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://..."
                    className="h-8 text-xs"
                  />
                  <Button type="submit" size="sm" className="h-8 text-xs">
                    Embed
                  </Button>
                </form>
              )}
            </>
          )}

          {uploadError && (
            <p className="text-xs text-destructive">{uploadError}</p>
          )}
        </div>
      ) : (
        <figure className="group/img relative flex flex-col items-center rounded-lg border bg-secondary/20 p-2">
          <div
            className="relative overflow-hidden rounded-md transition-all"
            style={{ width: `${widthPercent}%` }}
          >
            <img
              src={resolveMediaUrl(block.properties.url)}
              alt={block.properties.alt || block.properties.caption || 'Uploaded image'}
              className="h-auto w-full rounded-md object-contain"
            />

            <div className="absolute right-2 top-2 flex items-center gap-1 rounded-md bg-background/90 p-1 opacity-0 shadow-sm backdrop-blur-sm transition-opacity group-hover/img:opacity-100">
              {([50, 75, 100] as const).map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => onUpdateProperties({ width: pct }, true)}
                  className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                    widthPercent === pct
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-accent'
                  }`}
                >
                  {pct}%
                </button>
              ))}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Replace image"
                className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onDelete}
                title="Delete image block"
                className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-1.5 flex w-full max-w-md items-center gap-2">
            <input
              value={block.properties.caption ?? ''}
              onChange={(e) => onUpdateProperties({ caption: e.target.value })}
              placeholder="Write a caption..."
              className="w-full bg-transparent text-center text-xs text-muted-foreground placeholder:text-muted-foreground/50 focus:outline-none"
            />
          </div>
          {uploading && (
            <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" />
              Replacing image...
            </div>
          )}
        </figure>
      )}
    </div>
  );
}
