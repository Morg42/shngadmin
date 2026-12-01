import { TreeNode } from 'primeng/api';
import { ItemTreeSortMode } from '../../common/models/item-tree';

/** Tree node that remembers its position among its siblings as the server sent them. */
export interface LoadOrderedTreeNode extends TreeNode {
  loadIndex?: number;
  children?: LoadOrderedTreeNode[];
}

/** Natural, case-insensitive label order ('licht2' before 'licht10', 'Bad' equal to 'bad'). */
const labelCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Stamps every node of *nodes* (recursively) with its index among its siblings; returns *nodes*. */
export function markLoadOrder<T extends LoadOrderedTreeNode>(nodes: T[]): T[] {
  nodes.forEach((node, index) => {
    node.loadIndex = index;
    if (node.children) markLoadOrder(node.children);
  });
  return nodes;
}

/**
 * Orders the siblings on every level of *nodes* in place, by load order or
 * alphabetically by label (equal labels keep their load order). The node
 * objects stay the same, so their expanded/selected state survives a
 * switch. Expects the load order stamped by markLoadOrder(); returns *nodes*.
 */
export function sortTree<T extends LoadOrderedTreeNode>(nodes: T[], mode: ItemTreeSortMode): T[] {
  const byLoad = (a: LoadOrderedTreeNode, b: LoadOrderedTreeNode): number =>
    (a.loadIndex ?? 0) - (b.loadIndex ?? 0);
  const compare =
    mode === 'alphabetical'
      ? (a: LoadOrderedTreeNode, b: LoadOrderedTreeNode): number =>
          labelCollator.compare(a.label ?? '', b.label ?? '') || byLoad(a, b)
      : byLoad;
  const sortLevel = (level: LoadOrderedTreeNode[]): void => {
    level.sort(compare);
    level.forEach((node) => node.children && sortLevel(node.children));
  };
  sortLevel(nodes);
  return nodes;
}
