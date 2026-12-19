import loggersFixture from '../../../testing/fixtures/api/loggers/default.json';
import { LoggerInfo, LoggersApiResponse } from '../../common/models/loggers-info';
import { loggerRecord, loggersByTab } from './logger-records';

const key = (k: string): string => k;

function logger(changes: Partial<LoggerInfo> = {}): LoggerInfo {
  return {
    level: 'INFO',
    handlers: [],
    active: { disabled: false, level: 'DEBUG', filters: [], handlers: [], logfiles: [] },
    ...changes,
  };
}

describe('loggersByTab()', () => {
  it('sorts loggers by the first part of their name, the root logger first', () => {
    const names = [
      'lib.item',
      'root',
      '__main__',
      'logics',
      'logics.a',
      'plugins.b',
      'items.c',
      'x',
    ];
    const tabs = loggersByTab(Object.fromEntries(names.map((n) => [n, logger()])));
    expect(tabs).toEqual({
      logics: ['logics', 'logics.a'],
      plugins: ['plugins.b'],
      items: ['items.c'],
      advanced: ['root', '__main__', 'lib.item'],
      custom: ['x'],
    });
  });

  it('does not take a name for a group that only starts like one', () => {
    expect(loggersByTab({ library: logger(), pluginsfoo: logger() }).custom).toEqual([
      'library',
      'pluginsfoo',
    ]);
  });

  it('leaves out loggers without a configured level, except custom ones', () => {
    const { level: _level, ...unconfigured } = logger();
    const tabs = loggersByTab({
      'lib.a': unconfigured as LoggerInfo,
      other: unconfigured as LoggerInfo,
    });
    expect(tabs.advanced).toEqual([]);
    expect(tabs.custom).toEqual(['other']);
  });
});

describe('loggerRecord()', () => {
  const fieldsOf = (name: string, info: LoggerInfo) => loggerRecord(name, info, true, key).fields;

  it('shows the active level in the list', () => {
    expect(loggerRecord('logics.a', logger(), true, key).value).toBe('DEBUG');
  });

  it('greys out loggers of parts that are not loaded', () => {
    expect(loggerRecord('logics.a', logger(), false, key).muted).toBe(true);
  });

  it('names the parent that handles the messages of a logger without handlers', () => {
    expect(fieldsOf('plugins.a.b', logger())[0].value).toBe('→ plugins.a');
    expect(fieldsOf('plugins', logger())[0].value).toBe('→ root');
  });

  it('links log files to their page', () => {
    const info = logger({ handlers: ['file'] });
    info.active.logfiles = ['/var/log/my log.log'];
    expect(fieldsOf('logics.a', info)).toContainEqual({
      label: 'LOGGERS.LOGFILES',
      value: 'my log.log',
      route: '/logs/display/my%20log.log',
    });
  });

  it('builds a record for every listed logger of a real answer', () => {
    const { loggers } = loggersFixture as unknown as LoggersApiResponse;
    const names = Object.values(loggersByTab(loggers)).flat();
    expect(names.length).toBeGreaterThan(10);
    for (const name of names) {
      expect(loggerRecord(name, loggers[name], true, key).value).toBeTruthy();
    }
  });
});
