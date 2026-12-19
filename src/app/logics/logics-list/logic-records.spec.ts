import { LogicsGroupType, LogicsinfoType } from '../../common/models/logics-info';
import { logicRecord, logicRecordGroups } from './logic-records';

const key = (k: string): string => k;

function logic(changes: Partial<LogicsinfoType> = {}): LogicsinfoType {
  return {
    name: 'gate',
    filename: 'gate.py',
    pathname: '/logics/gate.py',
    logictype: 'Python',
    enabled: true,
    userlogic: true,
    crontab: '',
    cycle: '',
    last_run: '',
    next_exec: '',
    visu_acl: '',
    watch_item: [],
    ...changes,
  };
}

const group = (name: string, changes: Partial<LogicsGroupType> = {}): LogicsGroupType => ({
  name,
  title: '',
  description: '',
  ...changes,
});

describe('logicRecord()', () => {
  it('shows state, description and next run in the list', () => {
    const record = logicRecord(logic({ description: 'Opens it', next_exec: '06:00' }), key);
    expect(record).toMatchObject({
      name: 'gate',
      note: 'Opens it · 06:00',
      status: { tone: 'ok', text: 'LOGICS.ENABLED' },
    });
    expect(logicRecord(logic({ enabled: false }), key).status).toMatchObject({
      tone: 'error',
      text: 'LOGICS.DISABLED',
    });
  });

  it('lists only what is set', () => {
    expect(logicRecord(logic({ cycle: '300', crontab: ['init', '0 6 * *'] }), key).fields).toEqual([
      { label: 'LOGICS.CYCLE', value: '300' },
      { label: 'LOGICS.CRONTAB', value: 'init | 0 6 * *' },
      { label: 'LOGICS.FILENAME', value: 'gate.py' },
    ]);
  });

  it('lists the watched items one by one', () => {
    expect(logicRecord(logic({ watch_item_list: ['a.b', 'c.d'] }), key).sections).toEqual([
      { heading: 'LOGICS.WATCH_ITEMS', fields: [{ value: 'a.b' }, { value: 'c.d' }] },
    ]);
  });
});

describe('logicRecordGroups()', () => {
  const user = [
    logic({ name: 'both', group: ['day', 'night'] }),
    logic({ name: 'day', group: ['day'] }),
    logic({ name: 'none', group: [''] }),
  ];
  const groups = [group('day', { title: 'By day' }), group('night', { unknown: true }), group('')];
  const shown = (...args: Parameters<typeof logicRecordGroups>) =>
    logicRecordGroups(...args).map((g) => [g.heading, ...g.records.map((r) => r.name)]);

  it('has a heading per group, with a logic in each of its groups', () => {
    expect(shown({ user, added: [], groups }, key)).toEqual([
      ['day - By day', 'both', 'day'],
      ['night LOGICS.UNKNOWN_GROUP', 'both'],
      ['LOGICS.NOGROUP_TITLE', 'none'],
    ]);
  });

  it('is one list without groups', () => {
    expect(shown({ user, added: [] }, key)).toEqual([[undefined, 'both', 'day', 'none']]);
  });

  it('leaves out groups without a match, and ends with the logics that are not loaded', () => {
    const added = [logic({ name: 'new' })];
    expect(shown({ user: [user[2]], added, groups }, key)).toEqual([
      ['LOGICS.NOGROUP_TITLE', 'none'],
      ['LOGICS.NEW_LOGICS', 'new'],
    ]);
  });
});
