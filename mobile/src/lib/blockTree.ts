import type { BlockItem, BlockProperties, BlockType } from '@/types/notion';

export interface BlockTreeStructure {
  byId: Map<string, BlockItem>;
  rootIds: string[];
  childrenByParent: Map<string, string[]>;
}

export function generateBlockId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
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

export function normalizeBlocks(blocks: BlockItem[]): BlockItem[] {
  const tree = buildBlockTree(blocks);
  const updated = new Map<string, BlockItem>();

  tree.rootIds.forEach((id, idx) => {
    const blk = tree.byId.get(id);
    if (!blk) return;
    const childIds = tree.childrenByParent.get(id) ?? [];
    updated.set(id, { ...blk, parentId: null, order: idx, children: childIds });
  });

  for (const [parentId, childIds] of tree.childrenByParent.entries()) {
    childIds.forEach((childId, idx) => {
      const blk = tree.byId.get(childId);
      if (!blk) return;
      const grandChildren = tree.childrenByParent.get(childId) ?? [];
      updated.set(childId, {
        ...blk,
        parentId,
        order: idx,
        children: grandChildren,
      });
    });
  }

  return Array.from(updated.values());
}

export interface FlattenedBlockEntry {
  block: BlockItem;
  depth: number;
  numberedIndex: number;
}

export function flattenBlocksWithDepth(blocks: BlockItem[]): FlattenedBlockEntry[] {
  const tree = buildBlockTree(blocks);
  const entries: FlattenedBlockEntry[] = [];
  const visited = new Set<string>();

  const walk = (ids: string[], depth: number) => {
    let numberCounter = 0;
    for (const id of ids) {
      if (visited.has(id)) continue;
      visited.add(id);
      const blk = tree.byId.get(id);
      if (!blk) continue;

      if (blk.type === 'numbered_list') {
        numberCounter += 1;
      } else {
        numberCounter = 0;
      }

      entries.push({
        block: blk,
        depth,
        numberedIndex: Math.max(1, numberCounter),
      });

      const childIds = tree.childrenByParent.get(id);
      if (childIds && childIds.length > 0) {
        walk(childIds, depth + 1);
      }
    }
  };

  walk(tree.rootIds, 0);
  return entries;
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
