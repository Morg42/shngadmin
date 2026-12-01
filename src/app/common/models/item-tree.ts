/** One node of the admin API's item tree (GET /api/items/tree). */
export interface ItemTreeNode {
  /** Last path segment, or the full path when the admin module's itemtree_fullpath is set. */
  label: string;
  path: string;
  name: string;
  /** [number of children] */
  tags: number[];
  children: ItemTreeNode[];
}

/** Top-level nodes of the item tree: sorted A-Z by the server, every level below in load order. */
export type ItemTree = ItemTreeNode[];

/**
 * Order of sibling nodes in the item tree view: as the server sends them
 * ('load': top level A-Z, below in load order) or alphabetical on every level.
 */
export type ItemTreeSortMode = 'load' | 'alphabetical';
