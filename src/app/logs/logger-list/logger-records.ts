import { LoggerInfo, LoggersType } from '../../common/models/loggers-info';
import { ListRecord, RecordField } from '../../common/models/record-list';
import { Translate } from '../../common/utils/translate.utils';
import { PAGE_TABS } from '../../navigation';

/** Tab of the logger page. */
export type LoggerTab = (typeof PAGE_TABS.loggers)[number]['id'];

/** Tab of each top-level logger name; every other logger is a custom one. */
const TAB_BY_ROOT: Record<string, LoggerTab | undefined> = {
  logics: 'logics',
  plugins: 'plugins',
  items: 'items',
  functions: 'advanced',
  lib: 'advanced',
  modules: 'advanced',
};

/** Advanced loggers that have no children. */
const SINGLE_ADVANCED = ['root', '__main__'];

function tabOf(name: string): LoggerTab {
  if (SINGLE_ADVANCED.includes(name)) return 'advanced';
  return TAB_BY_ROOT[name.split('.')[0]] ?? 'custom';
}

/** True if the logger is listed: it is configured, or it is a custom one that exists at runtime. */
function isListed(name: string, logger: LoggerInfo, tab: LoggerTab): boolean {
  return (
    name === 'root' || (tab === 'custom' ? logger.active !== undefined : logger.level !== undefined)
  );
}

/**
 * Sorts the loggers into the tabs of the page.
 *
 * @param loggers loggers by name, as /api/loggers returns them
 * @returns names per tab in alphabetical order, the root logger first
 */
export function loggersByTab(loggers: LoggersType): Record<LoggerTab, string[]> {
  const tabs: Record<LoggerTab, string[]> = {
    logics: [],
    plugins: [],
    items: [],
    advanced: [],
    custom: [],
  };
  for (const name of Object.keys(loggers).sort()) {
    const tab = tabOf(name);
    if (!isListed(name, loggers[name], tab)) continue;
    if (name === 'root') {
      tabs[tab].unshift(name);
    } else {
      tabs[tab].push(name);
    }
  }
  return tabs;
}

/** Name of the logger above this one, empty for top-level loggers. */
export function parentLogger(name: string): string {
  return name.split('.').slice(0, -1).join('.');
}

/** File name without its directory. */
export function fileName(path: string): string {
  return path.substring(path.lastIndexOf('/') + 1);
}

function handlerFields(name: string, logger: LoggerInfo, translate: Translate): RecordField[] {
  const own = (logger.handlers ?? []).filter(Boolean);
  if (own.length === 0) {
    return [{ label: translate('LOGGERS.HANDLERS'), value: `→ ${parentLogger(name) || 'root'}` }];
  }
  return [
    { label: translate('LOGGERS.HANDLERS'), value: own.join(', ') },
    {
      label: translate('LOGGERS.HANDLER_TYPES'),
      value: logger.active.handlers.filter(Boolean).join(', '),
    },
  ];
}

/**
 * Builds the record of a logger; its level is part of the controls on its page.
 *
 * @param name name of the logger
 * @param logger configuration and active state
 * @param loaded false for loggers of logics and plugins that are not loaded
 * @param translate translation function
 */
export function loggerRecord(
  name: string,
  logger: LoggerInfo,
  loaded: boolean,
  translate: Translate,
): ListRecord {
  const logfiles = logger.active.logfiles.filter(Boolean).map(fileName);
  return {
    id: name,
    name,
    muted: !loaded,
    note: logger.handlers?.filter(Boolean).join(', ') || undefined,
    value: logger.active.level,
    fields: [
      ...handlerFields(name, logger, translate),
      ...(logger.propagate === false
        ? [
            {
              label: translate('LOGGERS.NO_PROPAGATION'),
              value: translate('LOGGERS.NO_PROPAGATION_2'),
            },
          ]
        : []),
      ...logfiles.map((file) => ({
        label: translate('LOGGERS.LOGFILES'),
        value: file,
        route: `/logs/display/${encodeURIComponent(file)}`,
      })),
    ],
  };
}
