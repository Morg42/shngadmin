import { EditorState, Extension, RangeSetBuilder, Text } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate } from '@codemirror/view';
import { LogPartKind, LogSeverity, parseLogLine } from './log-line-parser';

/** Lines searched upwards for the start of the entry that the first visible line belongs to. */
const MAX_LOOKBACK_LINES = 500;

const SEVERITY_LINES: Readonly<Record<LogSeverity, Decoration>> = {
  debug: Decoration.line({ class: 'cm-log-debug' }),
  info: Decoration.line({ class: 'cm-log-info' }),
  notice: Decoration.line({ class: 'cm-log-notice' }),
  warning: Decoration.line({ class: 'cm-log-warning' }),
  error: Decoration.line({ class: 'cm-log-error' }),
  critical: Decoration.line({ class: 'cm-log-critical' }),
};

const PART_MARKS: Readonly<Record<LogPartKind, Decoration>> = {
  timestamp: Decoration.mark({ class: 'cm-log-timestamp' }),
  level: Decoration.mark({ class: 'cm-log-level' }),
  logger: Decoration.mark({ class: 'cm-log-logger' }),
  function: Decoration.mark({ class: 'cm-log-function' }),
  file: Decoration.mark({ class: 'cm-log-file' }),
  line: Decoration.mark({ class: 'cm-log-line' }),
  thread: Decoration.mark({ class: 'cm-log-thread' }),
  message: Decoration.mark({ class: 'cm-log-message' }),
};

/** Severity of the entry that starts above the line, undefined if none is found. */
function severityAbove(doc: Text, lineNumber: number): LogSeverity | undefined {
  const last = Math.max(1, lineNumber - MAX_LOOKBACK_LINES);
  for (let number = lineNumber - 1; number >= last; number--) {
    const entry = parseLogLine(doc.line(number).text);
    if (entry) return entry.severity;
  }
  return undefined;
}

/**
 * Builds the decorations of the lines in the ranges. Lines that start no entry, such as those of a
 * traceback, get the severity of the entry above them.
 *
 * @param ranges ascending document ranges, as in `EditorView.visibleRanges`
 */
export function logDecorations(
  state: EditorState,
  ranges: readonly { from: number; to: number }[],
): DecorationSet {
  const { doc } = state;
  const builder = new RangeSetBuilder<Decoration>();
  let severity: LogSeverity | undefined;
  let previous = 0;

  for (const range of ranges) {
    const first = Math.max(doc.lineAt(range.from).number, previous + 1);
    const last = doc.lineAt(range.to).number;
    for (let number = first; number <= last; number++) {
      const line = doc.line(number);
      const entry = parseLogLine(line.text);
      if (entry) {
        severity = entry.severity;
      } else if (number !== previous + 1 || previous === 0) {
        severity = severityAbove(doc, number);
      }
      if (severity) builder.add(line.from, line.from, SEVERITY_LINES[severity]);
      for (const part of entry?.parts ?? []) {
        builder.add(line.from + part.from, line.from + part.to, PART_MARKS[part.kind]);
      }
      previous = number;
    }
  }
  return builder.finish();
}

/** Decorates only the visible lines, so the effort does not depend on the length of the log. */
const logHighlighter = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = logDecorations(view.state, view.visibleRanges);
    }

    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = logDecorations(update.state, update.view.visibleRanges);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

const logTheme = EditorView.baseTheme({
  '.cm-log-level': { fontWeight: 'bold' },

  '&light .cm-log-debug': { color: '#5f6672' },
  '&light .cm-log-notice': { color: '#1d4ed8' },
  '&light .cm-log-warning': {
    color: '#854d0e',
    backgroundColor: '#f59e0b1f',
    boxShadow: 'inset 3px 0 #d97706',
  },
  '&light .cm-log-error': {
    color: '#b91c1c',
    backgroundColor: '#ef44441a',
    boxShadow: 'inset 3px 0 #dc2626',
  },
  '&light .cm-log-critical': {
    color: '#991b1b',
    backgroundColor: '#ef444433',
    boxShadow: 'inset 3px 0 #991b1b',
  },
  '&light .cm-log-critical .cm-log-level': { color: '#ffffff', backgroundColor: '#b91c1c' },
  '&light .cm-log-timestamp, &light .cm-log-thread': { color: '#5a6270' },
  '&light .cm-log-logger': { color: '#0f5f59' },
  '&light .cm-log-function, &light .cm-log-file, &light .cm-log-line': { color: '#6d28d9' },

  '&dark .cm-log-debug': { color: '#9aa3b2' },
  '&dark .cm-log-notice': { color: '#6cb6f5' },
  '&dark .cm-log-warning': {
    color: '#e5c07b',
    backgroundColor: '#e5c07b1a',
    boxShadow: 'inset 3px 0 #e5c07b',
  },
  '&dark .cm-log-error': {
    color: '#ff9aa0',
    backgroundColor: '#e0525c26',
    boxShadow: 'inset 3px 0 #e0525c',
  },
  '&dark .cm-log-critical': {
    color: '#ffb3b7',
    backgroundColor: '#e0525c40',
    boxShadow: 'inset 3px 0 #ff6b75',
  },
  '&dark .cm-log-critical .cm-log-level': { color: '#ffffff', backgroundColor: '#b3262e' },
  '&dark .cm-log-timestamp, &dark .cm-log-thread': { color: '#a3b991' },
  '&dark .cm-log-logger': { color: '#6fc7d1' },
  '&dark .cm-log-function, &dark .cm-log-file, &dark .cm-log-line': { color: '#d19ae6' },
});

/** Colors log lines by severity and sets off their parts, in the light and the dark theme. */
export function logHighlighting(): Extension {
  return [logHighlighter, logTheme];
}
