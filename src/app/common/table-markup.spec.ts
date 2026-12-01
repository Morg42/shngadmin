/**
 * Table structure of every component template.
 *
 * Angular creates template DOM nodes directly, without the HTML parser's
 * table fix-ups: a <div> written inside a <table> stays there, and a <th>
 * written directly inside a <thead> gets no <tr>. Such tables lay out
 * unpredictably and break sticky header rows, so each table element may
 * only contain the elements HTML allows at that position. Control-flow
 * blocks, <ng-container> and <ng-template> add no DOM element and are looked
 * through. A component element inside a <tr> is allowed: its host is
 * expected to be `display: contents` and render the cells itself.
 */
import {
  parseTemplate,
  TmplAstDeferredBlock,
  TmplAstElement,
  TmplAstForLoopBlock,
  TmplAstIfBlock,
  TmplAstNode,
  TmplAstRecursiveVisitor,
  TmplAstSwitchBlock,
  TmplAstTemplate,
} from '@angular/compiler';
import { readdirSync, readFileSync } from 'fs';
import { join, relative } from 'path';

const APP_DIR = join(__dirname, '..');

/** Element names allowed as DOM children of each table element. */
const ALLOWED_CHILDREN: Readonly<Record<string, readonly string[]>> = {
  table: ['caption', 'colgroup', 'thead', 'tbody', 'tfoot', 'tr'],
  thead: ['tr'],
  tbody: ['tr'],
  tfoot: ['tr'],
  tr: ['th', 'td'],
  colgroup: ['col'],
};

/** All component templates below src/app. */
function templateFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return templateFiles(path);
    return entry.name.endsWith('.component.html') ? [path] : [];
  });
}

/** The elements that become DOM children of a node's parent, looking through blocks and containers. */
function domChildren(nodes: readonly TmplAstNode[]): TmplAstElement[] {
  return nodes.flatMap((node): TmplAstElement[] => {
    if (node instanceof TmplAstElement) {
      return node.name === 'ng-container' ? domChildren(node.children) : [node];
    }
    if (node instanceof TmplAstTemplate) return domChildren(node.children);
    if (node instanceof TmplAstIfBlock)
      return node.branches.flatMap((b) => domChildren(b.children));
    if (node instanceof TmplAstForLoopBlock) {
      return [...domChildren(node.children), ...domChildren(node.empty?.children ?? [])];
    }
    if (node instanceof TmplAstSwitchBlock)
      return node.groups.flatMap((g) => domChildren(g.children));
    if (node instanceof TmplAstDeferredBlock) {
      return [node, node.placeholder, node.loading, node.error].flatMap((b) =>
        b ? domChildren(b.children) : [],
      );
    }
    return [];
  });
}

/** Static and bound attribute names of an element, e.g. 'scrollable' for [scrollable]. */
function attributeNames(element: TmplAstElement): string[] {
  return [...element.attributes, ...element.inputs].map((a) => a.name);
}

/**
 * Collects every <p-table> without a sticky header: one needs either an own
 * scroll area (scrollable with scrollHeight) or the shng-outer-sticky-head
 * class to stick to the page's scroll container.
 */
class PTableHeaderVisitor extends TmplAstRecursiveVisitor {
  readonly violations: string[] = [];

  override visitElement(element: TmplAstElement): void {
    if (element.name === 'p-table') {
      const names = attributeNames(element);
      const ownScrollArea = names.includes('scrollable') && names.includes('scrollHeight');
      const styleClass = element.attributes.find((a) => a.name === 'styleClass')?.value ?? '';
      if (!ownScrollArea && !styleClass.split(/\s+/).includes('shng-outer-sticky-head')) {
        this.violations.push(`<p-table> (line ${element.sourceSpan.start.line + 1})`);
      }
    }
    super.visitElement(element);
  }
}

/** Collects "<parent> > <child> (line n)" for every misplaced child of a table element. */
class TableStructureVisitor extends TmplAstRecursiveVisitor {
  readonly violations: string[] = [];

  override visitElement(element: TmplAstElement): void {
    const allowed = ALLOWED_CHILDREN[element.name];
    if (allowed) {
      for (const child of domChildren(element.children)) {
        const componentRow = element.name === 'tr' && child.name.includes('-');
        if (!allowed.includes(child.name) && !componentRow) {
          const line = child.sourceSpan.start.line + 1;
          this.violations.push(`<${element.name}> > <${child.name}> (line ${line})`);
        }
      }
    }
    super.visitElement(element);
  }
}

describe('table markup in component templates', () => {
  const files = templateFiles(APP_DIR);

  it('finds the component templates', () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it.each(files.map((file) => [relative(APP_DIR, file), file]))(
    '%s: table elements contain only valid children',
    (_name, file) => {
      const parsed = parseTemplate(readFileSync(file, 'utf-8'), file);
      expect(parsed.errors ?? []).toEqual([]);
      const visitor = new TableStructureVisitor();
      for (const node of parsed.nodes) node.visit(visitor);
      expect(visitor.violations).toEqual([]);
    },
  );

  it.each(files.map((file) => [relative(APP_DIR, file), file]))(
    '%s: every p-table has a sticky header',
    (_name, file) => {
      const visitor = new PTableHeaderVisitor();
      for (const node of parseTemplate(readFileSync(file, 'utf-8'), file).nodes)
        node.visit(visitor);
      expect(visitor.violations).toEqual([]);
    },
  );
});
