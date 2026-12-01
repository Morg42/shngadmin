import { TreeNode } from 'primeng/api';
import { markLoadOrder, sortTree } from './item-tree-sort.utils';

const node = (label: string, children: TreeNode[] = []): TreeNode => ({ label, children });
const labels = (nodes: TreeNode[]): (string | undefined)[] => nodes.map((n) => n.label);

/** A tree in load order: top level c/a/b, below a: x10/X2/x1. */
function loadOrderTree(): TreeNode[] {
  return [node('c'), node('a', [node('x10'), node('X2'), node('x1')]), node('b')];
}

describe('item tree sorting', () => {
  it('sorts every level alphabetically, ignoring case, numbers in natural order', () => {
    const tree = markLoadOrder(loadOrderTree());

    sortTree(tree, 'alphabetical');

    expect(labels(tree)).toEqual(['a', 'b', 'c']);
    expect(labels(tree[0].children!)).toEqual(['x1', 'X2', 'x10']);
  });

  it('restores the load order on every level', () => {
    const tree = markLoadOrder(loadOrderTree());
    sortTree(tree, 'alphabetical');

    sortTree(tree, 'load');

    expect(labels(tree)).toEqual(['c', 'a', 'b']);
    expect(labels(tree[1].children!)).toEqual(['x10', 'X2', 'x1']);
  });

  it('keeps the node objects, so their expanded state survives', () => {
    const tree = markLoadOrder(loadOrderTree());
    const a = tree[1];
    a.expanded = true;

    sortTree(tree, 'alphabetical');

    expect(tree[0]).toBe(a);
    expect(tree[0].expanded).toBe(true);
  });

  it('keeps the load order of a cloned tree', () => {
    const tree = structuredClone(markLoadOrder(loadOrderTree()));
    sortTree(tree, 'alphabetical');

    sortTree(tree, 'load');

    expect(labels(tree)).toEqual(['c', 'a', 'b']);
  });

  it('orders equal labels by load order', () => {
    const tree = markLoadOrder([node('b'), node('A'), node('a')]);

    sortTree(tree, 'alphabetical');

    expect(labels(tree)).toEqual(['A', 'a', 'b']);
  });

  it('sorts nodes without children', () => {
    const tree = markLoadOrder([{ label: 'b' }, { label: 'a' }]);

    sortTree(tree, 'alphabetical');

    expect(labels(tree)).toEqual(['a', 'b']);
  });
});
