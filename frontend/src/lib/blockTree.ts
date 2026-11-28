import type { BlockItem, BlockProperties, BlockType } from '@/types/notion';

export interface BlockTreeStructure {
  byId: Map<string, BlockItem>;
  rootIds: string[];
  childrenByParent: Map<string, string[]>;
}

export function generateBlockId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `blk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createBlockItem(
  pageId: string,
  overrides: Partial<BlockItem> = {}
): BlockItem {
  return {
    _id: overrides._id ?? generateBlockId(),
    pageId,
    parentId: overrides.parentId ?? null,
    type: overrides.type ?? 'paragraph',
    properties: overrides.properties ?? { text: '' },
    children: overrides.children ?? [],
    order: overrides.order ?? 0,
  };
}

/**
 * Normalizes a flat array of blocks into deterministic parent->children lists
 * and root block ordering. Handles any minor mismatches between `parentId`
 * and `parent.children` gracefully.
 */
export function buildBlockTree(blocks: BlockItem[]): BlockTreeStructure {
  const byId = new Map<string, BlockItem>();
  for (const block of blocks) {
    byId.set(block._id, block);
  }

  const childrenByParent = new Map<string, string[]>();
  const rootBlocks: BlockItem[] = [];
  const groupedByParent = new Map<string, BlockItem[]>();

  for (const block of blocks) {
    if (!block.parentId || !byId.has(block.parentId)) {
      rootBlocks.push(block);
    } else {
      const list = groupedByParent.get(block.parentId) ?? [];
      list.push(block);
      groupedByParent.set(block.parentId, list);
    }
  }

  rootBlocks.sort((a, b) => a.order - b.order);
  const rootIds = rootBlocks.map((b) => b._id);

  for (const [parentId, siblings] of groupedByParent.entries()) {
    const parent = byId.get(parentId);
    const preferredOrder = new Map<string, number>();
    if (parent && Array.isArray(parent.children)) {
      parent.children.forEach((childId, idx) => preferredOrder.set(childId, idx));
    }

    siblings.sort((a, b) => {
      const pa = preferredOrder.get(a._id);
      const pb = preferredOrder.get(b._id);
      if (pa !== undefined && pb !== undefined) return pa - pb;
      if (pa !== undefined) return -1;
      if (pb !== undefined) return 1;
      return a.order - b.order;
    });

    childrenByParent.set(
      parentId,
      siblings.map((s) => s._id)
    );
  }

  return { byId, rootIds, childrenByParent };
}

/**
 * Ensures every sibling group has sequential `order = 0..n-1` and every parent
 * block's `children` array mirrors its ordered child IDs.
 */
export function normalizeBlocks(blocks: BlockItem[]): BlockItem[] {
  const tree = buildBlockTree(blocks);
  const updated = new Map<string, BlockItem>();

  const cloneWith = (block: BlockItem, order: number, children: string[]): BlockItem => ({
    ...block,
    order,
    children,
  });

  tree.rootIds.forEach((id, idx) => {
    const blk = tree.byId.get(id);
    if (!blk) return;
    const childIds = tree.childrenByParent.get(id) ?? [];
    updated.set(id, cloneWith({ ...blk, parentId: null }, idx, childIds));
  });

  for (const [parentId, childIds] of tree.childrenByParent.entries()) {
    childIds.forEach((childId, idx) => {
      const blk = tree.byId.get(childId);
      if (!blk) return;
      const grandChildren = tree.childrenByParent.get(childId) ?? [];
      updated.set(childId, cloneWith({ ...blk, parentId }, idx, grandChildren));
    });
  }

  return Array.from(updated.values());
}

export function flattenVisibleBlockIds(blocks: BlockItem[]): string[] {
  const tree = buildBlockTree(blocks);
  const result: string[] = [];
  const visited = new Set<string>();

  const walk = (ids: string[]) => {
    for (const id of ids) {
      if (visited.has(id)) continue;
      visited.add(id);
      result.push(id);
      const childIds = tree.childrenByParent.get(id);
      if (childIds && childIds.length > 0) {
        walk(childIds);
      }
    }
  };

  walk(tree.rootIds);
  return result;
}

export function getNumberedListIndex(blocks: BlockItem[], blockId: string): number {
  const tree = buildBlockTree(blocks);
  const target = tree.byId.get(blockId);
  if (!target) return 1;

  const siblingIds = target.parentId
    ? tree.childrenByParent.get(target.parentId) ?? []
    : tree.rootIds;

  let count = 0;
  for (const id of siblingIds) {
    const blk = tree.byId.get(id);
    if (!blk) continue;
    if (blk.type === 'numbered_list') {
      count += 1;
    } else {
      count = 0;
    }
    if (id === blockId) {
      return Math.max(1, count);
    }
  }
  return 1;
}

export function insertSiblingAfter(
  blocks: BlockItem[],
  afterBlockId: string | null,
  newBlock: BlockItem
): BlockItem[] {
  if (!afterBlockId) {
    return normalizeBlocks([
      ...blocks,
      { ...newBlock, parentId: null, order: blocks.length },
    ]);
  }

  const tree = buildBlockTree(blocks);
  const anchor = tree.byId.get(afterBlockId);
  if (!anchor) {
    return normalizeBlocks([
      ...blocks,
      { ...newBlock, parentId: null, order: blocks.length },
    ]);
  }

  const parentId = anchor.parentId ?? null;
  const siblingIds = parentId
    ? [...(tree.childrenByParent.get(parentId) ?? [])]
    : [...tree.rootIds];

  const anchorIndex = siblingIds.indexOf(afterBlockId);
  const insertIndex = anchorIndex === -1 ? siblingIds.length : anchorIndex + 1;
  siblingIds.splice(insertIndex, 0, newBlock._id);

  const nextBlocks = blocks.map((b) => {
    if (parentId && b._id === parentId) {
      return { ...b, children: siblingIds };
    }
    const siblingPos = siblingIds.indexOf(b._id);
    if (siblingPos !== -1) {
      return { ...b, order: siblingPos };
    }
    return b;
  });

  nextBlocks.push({
    ...newBlock,
    parentId,
    order: insertIndex,
  });

  return normalizeBlocks(nextBlocks);
}

export function indentBlock(blocks: BlockItem[], blockId: string): BlockItem[] {
  const tree = buildBlockTree(blocks);
  const target = tree.byId.get(blockId);
  if (!target) return blocks;

  const siblingIds = target.parentId
    ? tree.childrenByParent.get(target.parentId) ?? []
    : tree.rootIds;

  const index = siblingIds.indexOf(blockId);
  if (index <= 0) return blocks;

  const newParentId = siblingIds[index - 1];
  const newParent = tree.byId.get(newParentId);
  if (!newParent) return blocks;

  const newParentChildren = [...(tree.childrenByParent.get(newParentId) ?? []), blockId];

  const nextBlocks = blocks.map((b) => {
    if (b._id === blockId) {
      return { ...b, parentId: newParentId, order: newParentChildren.length - 1 };
    }
    if (b._id === newParentId) {
      return { ...b, children: newParentChildren };
    }
    if (target.parentId && b._id === target.parentId) {
      return {
        ...b,
        children: (tree.childrenByParent.get(target.parentId) ?? []).filter(
          (id) => id !== blockId
        ),
      };
    }
    return b;
  });

  return normalizeBlocks(nextBlocks);
}

export function outdentBlock(blocks: BlockItem[], blockId: string): BlockItem[] {
  const tree = buildBlockTree(blocks);
  const target = tree.byId.get(blockId);
  if (!target || !target.parentId) return blocks;

  const currentParent = tree.byId.get(target.parentId);
  if (!currentParent) return blocks;

  const grandParentId = currentParent.parentId ?? null;
  const grandParentSiblings = grandParentId
    ? [...(tree.childrenByParent.get(grandParentId) ?? [])]
    : [...tree.rootIds];

  const parentIndex = grandParentSiblings.indexOf(currentParent._id);
  const insertIndex =
    parentIndex === -1 ? grandParentSiblings.length : parentIndex + 1;
  grandParentSiblings.splice(insertIndex, 0, blockId);

  const nextBlocks = blocks.map((b) => {
    if (b._id === blockId) {
      return { ...b, parentId: grandParentId, order: insertIndex };
    }
    if (b._id === currentParent._id) {
      return {
        ...b,
        children: (tree.childrenByParent.get(currentParent._id) ?? []).filter(
          (id) => id !== blockId
        ),
      };
    }
    if (grandParentId && b._id === grandParentId) {
      return { ...b, children: grandParentSiblings };
    }
    const gpIdx = grandParentSiblings.indexOf(b._id);
    if (gpIdx !== -1) {
      return { ...b, order: gpIdx };
    }
    return b;
  });

  return normalizeBlocks(nextBlocks);
}

export function moveBlockByOffset(
  blocks: BlockItem[],
  blockId: string,
  direction: 'up' | 'down'
): BlockItem[] {
  const tree = buildBlockTree(blocks);
  const target = tree.byId.get(blockId);
  if (!target) return blocks;

  const siblingIds = target.parentId
    ? [...(tree.childrenByParent.get(target.parentId) ?? [])]
    : [...tree.rootIds];

  const idx = siblingIds.indexOf(blockId);
  if (idx === -1) return blocks;

  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= siblingIds.length) return blocks;

  [siblingIds[idx], siblingIds[swapIdx]] = [siblingIds[swapIdx], siblingIds[idx]];

  const nextBlocks = blocks.map((b) => {
    if (target.parentId && b._id === target.parentId) {
      return { ...b, children: siblingIds };
    }
    const newPos = siblingIds.indexOf(b._id);
    if (newPos !== -1) {
      return { ...b, order: newPos };
    }
    return b;
  });

  return normalizeBlocks(nextBlocks);
}

function isDescendant(
  tree: BlockTreeStructure,
  ancestorId: string,
  candidateId: string
): boolean {
  const stack = [...(tree.childrenByParent.get(ancestorId) ?? [])];
  const visited = new Set<string>();
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (id === candidateId) return true;
    if (visited.has(id)) continue;
    visited.add(id);
    const children = tree.childrenByParent.get(id);
    if (children) stack.push(...children);
  }
  return false;
}

export function moveBlockToTarget(
  blocks: BlockItem[],
  sourceId: string,
  targetId: string,
  position: 'before' | 'after'
): BlockItem[] {
  if (sourceId === targetId) return blocks;
  const tree = buildBlockTree(blocks);
  const source = tree.byId.get(sourceId);
  const target = tree.byId.get(targetId);
  if (!source || !target) return blocks;
  if (isDescendant(tree, sourceId, targetId)) return blocks;

  const oldParentId = source.parentId ?? null;
  const newParentId = target.parentId ?? null;

  const nextSiblings = (
    newParentId ? [...(tree.childrenByParent.get(newParentId) ?? [])] : [...tree.rootIds]
  ).filter((id) => id !== sourceId);

  const targetIdx = nextSiblings.indexOf(targetId);
  if (targetIdx === -1) return blocks;
  const insertAt = position === 'before' ? targetIdx : targetIdx + 1;
  nextSiblings.splice(insertAt, 0, sourceId);

  const nextBlocks = blocks.map((b) => {
    if (b._id === sourceId) {
      return { ...b, parentId: newParentId, order: insertAt };
    }
    if (oldParentId && b._id === oldParentId && oldParentId !== newParentId) {
      return {
        ...b,
        children: (tree.childrenByParent.get(oldParentId) ?? []).filter(
          (id) => id !== sourceId
        ),
      };
    }
    if (newParentId && b._id === newParentId) {
      return { ...b, children: nextSiblings };
    }
    const pos = nextSiblings.indexOf(b._id);
    if (pos !== -1) {
      return { ...b, order: pos };
    }
    return b;
  });

  return normalizeBlocks(nextBlocks);
}

/**
 * Deletes a block; any direct children are promoted to the deleted block's
 * parent so nested content is never accidentally lost on Backspace.
 */
export function deleteBlockPromoteChildren(
  blocks: BlockItem[],
  blockId: string
): { nextBlocks: BlockItem[]; deletedIds: string[] } {
  const tree = buildBlockTree(blocks);
  const target = tree.byId.get(blockId);
  if (!target) {
    return { nextBlocks: blocks, deletedIds: [] };
  }

  const parentId = target.parentId ?? null;
  const childIds = tree.childrenByParent.get(blockId) ?? [];
  const siblingIds = parentId
    ? [...(tree.childrenByParent.get(parentId) ?? [])]
    : [...tree.rootIds];

  const idx = siblingIds.indexOf(blockId);
  if (idx !== -1) {
    siblingIds.splice(idx, 1, ...childIds);
  }

  const nextBlocks = blocks
    .filter((b) => b._id !== blockId)
    .map((b) => {
      if (childIds.includes(b._id)) {
        return { ...b, parentId };
      }
      if (parentId && b._id === parentId) {
        return { ...b, children: siblingIds };
      }
      const pos = siblingIds.indexOf(b._id);
      if (pos !== -1) {
        return { ...b, order: pos };
      }
      return b;
    });

  return {
    nextBlocks: normalizeBlocks(nextBlocks),
    deletedIds: [blockId],
  };
}

export function transformBlockType(
  blocks: BlockItem[],
  blockId: string,
  newType: BlockType,
  extraProperties: Partial<BlockProperties> = {}
): BlockItem[] {
  return blocks.map((b) => {
    if (b._id !== blockId) return b;

    const nextProps: BlockProperties = {
      ...b.properties,
      ...extraProperties,
    };

    if (newType === 'to_do' && nextProps.checked === undefined) {
      nextProps.checked = false;
    }
    if (newType === 'code' && !nextProps.language) {
      nextProps.language = 'typescript';
    }
    if (newType === 'divider') {
      nextProps.text = '';
    }

    return {
      ...b,
      type: newType,
      properties: nextProps,
    };
  });
}

export function diffDirtyBlockIds(
  previous: BlockItem[],
  next: BlockItem[]
): string[] {
  const prevMap = new Map(previous.map((b) => [b._id, b]));
  const dirty: string[] = [];

  for (const blk of next) {
    const old = prevMap.get(blk._id);
    if (
      !old ||
      old.parentId !== blk.parentId ||
      old.type !== blk.type ||
      old.order !== blk.order ||
      JSON.stringify(old.children) !== JSON.stringify(blk.children) ||
      JSON.stringify(old.properties) !== JSON.stringify(blk.properties)
    ) {
      dirty.push(blk._id);
    }
  }

  return dirty;
}
