import { SchedulerInfo } from '../../common/models/scheduler-info';
import { schedulerRecords } from './scheduler-records';

const key = (k: string): string => k;

const scheduler: SchedulerInfo = {
  group: 'plugin',
  name: 'plugins.a.poll',
  next: '2026-12-19 10:00:00+0100',
  cycle: '{60: None}',
  cron: '-',
  prio: 3,
  active: true,
  value: false,
  by: 'Init',
  task_type: 'method',
  task_name: 'poll',
};

const labels = (developerMode: boolean, changes: Partial<SchedulerInfo> = {}) =>
  schedulerRecords([{ ...scheduler, ...changes }], developerMode, key)[0].fields.map(
    (f) => f.label,
  );

describe('schedulerRecords()', () => {
  it('shows the next execution in the list', () => {
    expect(schedulerRecords([scheduler], false, key)[0]).toMatchObject({
      name: 'plugins.a.poll',
      note: '2026-12-19 10:00:00+0100',
    });
  });

  it('leaves out what a scheduler does not have, but keeps false as a value', () => {
    expect(labels(false)).toEqual([
      'SCHEDULERS.NEXT EXECUTION',
      'SCHEDULERS.CYCLE',
      'SCHEDULERS.PRIO',
      'SCHEDULERS.PARAMETERS',
    ]);
    expect(labels(false, { value: null })).not.toContain('SCHEDULERS.PARAMETERS');
  });

  it('adds task and trigger source in developer mode only', () => {
    expect(labels(true)).toEqual(
      expect.arrayContaining([
        'SCHEDULERS.TRIGGERED_BY',
        'SCHEDULERS.TASK_TYPE',
        'SCHEDULERS.TASK_NAME',
      ]),
    );
  });
});
