import { RunningTaskInfo, ThreadInfo } from '../../common/models/thread-info';
import { formatRuntime, threadRecordGroups } from './thread-records';

const key = (k: string, params?: Record<string, unknown>): string =>
  params ? `${k} ${JSON.stringify(params)}` : k;

const task: RunningTaskInfo = {
  type: 'logic',
  name: 'logics.slow',
  started_at: '2026-10-22T10:00:00+02:00',
  runtime: 187.4,
  runtime_warn: 120,
  overdue: true,
  trigger: null,
  task_id: 17,
  cancellable: true,
  cancel_requested: null,
  cancel_requests: 0,
};

function thread(name: string, changes: Partial<ThreadInfo> = {}): ThreadInfo {
  return { name, sort: name, id: '1', native_id: '2', alive: true, ...changes };
}

describe('threadRecordGroups()', () => {
  it('lists threads with a running task first, with their runtime', () => {
    const groups = threadRecordGroups([thread('idle'), thread('busy', { task })], 25, key);
    expect(groups.map((g) => g.records.map((r) => [r.name, r.value]))).toEqual([
      [['busy', '3 min 7 s']],
      [['idle', undefined]],
    ]);
    expect(groups[1].heading).toContain('25');
  });

  it('has no group for tasks while none is running', () => {
    expect(threadRecordGroups([thread('idle')], 1, key)).toHaveLength(1);
  });

  it('marks overdue runtimes and pending cancellations', () => {
    const cancelled = { ...task, cancel_requested: 3, cancel_requests: 2 };
    const [{ records }] = threadRecordGroups([thread('busy', { task: cancelled })], 1, key);
    expect(records[0].note).toBe('THREADS.CANCEL_PENDING {"count":2}');
    expect(records[0].fields).toContainEqual({
      label: 'THREADS.RUNTIME',
      value: '3 min 7 s',
      tone: 'warning',
    });
  });

  it('keeps thread pools apart that have the same number of threads', () => {
    const pools = [thread('a', { id: '(2 threads)' }), thread('b', { id: '(2 threads)' })];
    const [{ records }] = threadRecordGroups(pools, 4, key);
    expect(new Set(records.map((r) => r.id)).size).toBe(2);
  });
});

describe('formatRuntime()', () => {
  it('uses minutes from one minute on', () => {
    expect(formatRuntime(7.46)).toBe('7.5 s');
    expect(formatRuntime(60)).toBe('1 min 0 s');
  });
});
