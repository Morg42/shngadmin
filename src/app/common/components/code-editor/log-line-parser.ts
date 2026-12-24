/** Severity groups of the log levels, ordered from least to most severe. */
export type LogSeverity = 'debug' | 'info' | 'notice' | 'warning' | 'error' | 'critical';

/** Parts of a log line that are set off from each other. */
export type LogPartKind =
  | 'timestamp'
  | 'level'
  | 'logger'
  | 'function'
  | 'file'
  | 'line'
  | 'thread'
  | 'message';

/** A part of a log line; `from` and `to` are offsets into the line. */
export interface LogPart {
  kind: LogPartKind;
  from: number;
  to: number;
}

/** The first line of a log entry. */
export interface LogLine {
  /** Undefined if the format writes no level or an unknown one. */
  severity?: LogSeverity;
  /** Recognized parts in the order of the line, without overlaps. */
  parts: LogPart[];
}

/** Level names of Python and SmartHomeNG (`lib/log.py`). */
const SEVERITY_BY_LEVEL: Readonly<Record<string, LogSeverity>> = {
  DEVELOP: 'debug',
  DBGLOW: 'debug',
  DBGMED: 'debug',
  DBGHIGH: 'debug',
  DEBUG: 'debug',
  INFO: 'info',
  NOTICE: 'notice',
  WARNING: 'warning',
  WARN: 'warning',
  ERROR: 'error',
  CRITICAL: 'critical',
  FATAL: 'critical',
};

/** Levels shortened to one letter: `%(levelname).1s`. */
const SEVERITY_BY_LETTER: Readonly<Record<string, LogSeverity>> = {
  D: 'debug',
  I: 'info',
  N: 'notice',
  W: 'warning',
  E: 'error',
  C: 'critical',
};

const LEVEL_NAMES = Object.keys(SEVERITY_BY_LEVEL).join('|');
const TIME = String.raw`\d{2}:\d{2}:\d{2}(?:[.,]\d+)?`;
const ISO_DATE_TIME = String.raw`\d{4}-\d{2}-\d{2}[T; ] ?${TIME}`;
const MONTH_DATE_TIME = String.raw`\p{L}{3,5}\.? +\d{1,2} +${TIME}`;
const COMPACT_DATE_TIME = String.raw`\d{4} \d{6}`;
const ZONE = String.raw`(?: ?(?:[A-Z]{1,5}|[+-]\d{2}:?(?:\d{2})?))?`;
const DATE_TIME = `(?:${ISO_DATE_TIME}|${MONTH_DATE_TIME})`;

const TIMESTAMP_LEVEL = new RegExp(
  String.raw`^(?<timestamp>${DATE_TIME}${ZONE}) +(?<level>${LEVEL_NAMES})(?= |$)`,
  'du',
);
const LEVEL_TIMESTAMP = new RegExp(
  String.raw`^(?<level>${LEVEL_NAMES}|[DINWEC]) +(?<timestamp>${DATE_TIME}|${COMPACT_DATE_TIME})(?= |$)`,
  'du',
);
const TIMESTAMP_ONLY = new RegExp(String.raw`^(?<timestamp>${DATE_TIME})(?=[ ;]|$)`, 'du');

/** `<logger> [| or <module>] <function> ln:<line>`, ahead of the message. */
const COLUMNS_WITH_LINE =
  /^ +(?<logger>\S+) +(?:\| +|(?<file>\S+) +)?(?<function>\S+) +ln:(?<line>\d+)(?= |$)/d;
const LOGGER_COLUMN = /^ +(?<logger>\S+)(?= |$)/d;
/** Names given by Python's threading and by CherryPy contain spaces. */
const THREAD_COLUMN = /^ +(?<thread>CP Server Thread-\d+|Thread-\d+ \([^)]*\)|\S+)(?= |$)/d;

const THREAD_SEPARATOR = '  ----  ';
const SOURCE_SEPARATOR = '  --  (';
const SOURCE = /^(?<file>[^:()]+):(?<function>[^:()]+):(?<line>\d+)\) *$/d;

/** Converts the named groups of a match to parts; `offset` is where the matched text starts. */
function groupParts(match: RegExpExecArray, offset: number): LogPart[] {
  return Object.entries(match.indices?.groups ?? {})
    .filter(([, range]) => range !== undefined)
    .map(([kind, [from, to]]) => ({
      kind: kind as LogPartKind,
      from: from + offset,
      to: to + offset,
    }))
    .sort((a, b) => a.from - b.from);
}

/** Returns the part without surrounding spaces, or nothing if only spaces are left. */
function trimmedPart(text: string, kind: LogPartKind, from: number, to: number): LogPart[] {
  while (from < to && text[from] === ' ') from++;
  while (to > from && text[to - 1] === ' ') to--;
  return from < to ? [{ kind, from, to }] : [];
}

/** Recognizes the columns between level and end of line, which starts at `start`. */
function columnParts(text: string, start: number): LogPart[] {
  const rest = text.slice(start);

  const withLine = COLUMNS_WITH_LINE.exec(rest);
  if (withLine) {
    const messageStart = start + withLine[0].length;
    const separator = text.lastIndexOf(THREAD_SEPARATOR);
    const hasThread = separator >= messageStart;
    return [
      ...groupParts(withLine, start),
      ...trimmedPart(text, 'message', messageStart, hasThread ? separator : text.length),
      ...(hasThread
        ? trimmedPart(text, 'thread', separator + THREAD_SEPARATOR.length, text.length)
        : []),
    ];
  }

  const logger = LOGGER_COLUMN.exec(rest);
  if (!logger) return trimmedPart(text, 'message', start, text.length);
  const loggerEnd = start + logger[0].length;

  const separator = text.lastIndexOf(SOURCE_SEPARATOR);
  const sourceStart = separator + SOURCE_SEPARATOR.length;
  const source = separator >= loggerEnd ? SOURCE.exec(text.slice(sourceStart)) : null;
  if (!source) {
    return [...groupParts(logger, start), ...trimmedPart(text, 'message', loggerEnd, text.length)];
  }

  // Only the format that ends with the source has a thread column here.
  const thread = THREAD_COLUMN.exec(text.slice(loggerEnd, separator));
  const messageStart = loggerEnd + (thread?.[0].length ?? 0);
  return [
    ...groupParts(logger, start),
    ...(thread ? groupParts(thread, loggerEnd) : []),
    ...trimmedPart(text, 'message', messageStart, separator),
    ...groupParts(source, sourceStart),
  ];
}

/**
 * Recognizes the parts of the first line of a log entry by their pattern.
 *
 * Covers the formatters of `logging.yaml.default` and similar ones: a timestamp and a level, in either
 * order, followed by the columns of the format. Other lines that start with a timestamp yield only that part.
 *
 * @param text line without its line break
 * @returns undefined if no log entry starts with the line, as in a traceback or an unknown format
 */
export function parseLogLine(text: string): LogLine | undefined {
  const head = TIMESTAMP_LEVEL.exec(text) ?? LEVEL_TIMESTAMP.exec(text);
  if (head) {
    const level = head.groups?.['level'] ?? '';
    return {
      severity: SEVERITY_BY_LEVEL[level] ?? SEVERITY_BY_LETTER[level],
      parts: [...groupParts(head, 0), ...columnParts(text, head[0].length)],
    };
  }
  const timestamp = TIMESTAMP_ONLY.exec(text);
  return timestamp ? { parts: groupParts(timestamp, 0) } : undefined;
}
