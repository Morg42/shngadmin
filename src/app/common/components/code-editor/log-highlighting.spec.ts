import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { logDecorations, logHighlighting } from './log-highlighting';

const ERROR = '2026-12-23 20:47:40 ERROR    lib.item text';
const INFO = '2026-12-23 20:47:41 INFO     lib.item text';
const TRACEBACK = [
  '> Traceback (most recent call last):',
  '>   File "x.py", line 1, in <module>',
  '> ValueError: boom',
];

/** Severity class of each line in the lines first to last (1-based), undefined without one. */
function severities(lines: string[], first = 1, last = lines.length): (string | undefined)[] {
  const state = EditorState.create({ doc: lines.join('\n') });
  const from = state.doc.line(first).from;
  const to = state.doc.line(last).to;
  const classes = new Map<number, string>();
  logDecorations(state, [{ from, to }]).between(from, to, (start, end, decoration) => {
    if (start === end) classes.set(start, decoration.spec.class);
  });
  return Array.from({ length: last - first + 1 }, (_, i) =>
    classes.get(state.doc.line(first + i).from),
  );
}

describe('logDecorations', () => {
  it('gives the lines of a traceback the severity of their entry', () => {
    expect(severities([ERROR, ...TRACEBACK, INFO])).toEqual([
      ...Array(4).fill('cm-log-error'),
      'cm-log-info',
    ]);
  });

  it('finds the entry of a traceback that starts above the visible lines', () => {
    expect(severities([INFO, ERROR, ...TRACEBACK, INFO], 4, 6)).toEqual([
      'cm-log-error',
      'cm-log-error',
      'cm-log-info',
    ]);
  });

  it('leaves an unknown format uncolored', () => {
    expect(severities(['[lib.item] ERROR: text', '[lib.item] INFO: text'])).toEqual([
      undefined,
      undefined,
    ]);
  });

  it('handles ranges that share a line, as around a long line cut by the editor', () => {
    const state = EditorState.create({ doc: [ERROR, INFO].join('\n') });
    const ranges = [
      { from: 0, to: 10 },
      { from: 20, to: state.doc.length },
    ];
    const lineClasses: string[] = [];
    logDecorations(state, ranges).between(0, state.doc.length, (from, to, decoration) => {
      if (from === to) lineClasses.push(decoration.spec.class);
    });
    expect(lineClasses).toEqual(['cm-log-error', 'cm-log-info']);
  });
});

describe('logHighlighting', () => {
  it('follows a change of the text', () => {
    const view = new EditorView({ doc: ERROR, extensions: logHighlighting() });
    expect(view.dom.querySelector('.cm-log-error .cm-log-level')?.textContent).toBe('ERROR');

    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: INFO } });
    expect(view.dom.querySelector('.cm-log-error')).toBeNull();
    expect(view.dom.querySelector('.cm-log-info .cm-log-logger')?.textContent).toBe('lib.item');
    view.destroy();
  });
});
