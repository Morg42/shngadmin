import { ListRecord, RecordField } from '../../common/models/record-list';
import { SchedulerInfo } from '../../common/models/scheduler-info';
import { Translate } from '../../common/utils/translate.utils';

/** Placeholder of the server for "no cycle" and "no crontab". */
const NONE = '-';

/**
 * Builds the records of one kind of schedulers, in the given order.
 *
 * @param schedulers entries of /api/schedulers
 * @param developerMode true adds what the table shows in developer mode only
 * @param translate translation function
 */
export function schedulerRecords(
  schedulers: readonly SchedulerInfo[],
  developerMode: boolean,
  translate: Translate,
): ListRecord[] {
  const field = (key: string, value: unknown): RecordField[] =>
    value === undefined || value === null || value === '' || value === NONE
      ? []
      : [{ label: translate('SCHEDULERS.' + key), value: String(value) }];
  return schedulers.map((s) => ({
    id: s.name,
    name: s.name,
    note: s.next,
    fields: [
      ...field('NEXT EXECUTION', s.next),
      ...field('CYCLE', s.cycle),
      ...field('CRONTAB', s.cron),
      ...field('PRIO', s.prio),
      ...field(s.group === 'plugin' ? 'PARAMETERS' : 'VALUE', s.value),
      ...(developerMode
        ? [
            ...field('TRIGGERED_BY', s.by),
            ...field('TASK_TYPE', s.task_type),
            ...field('TASK_NAME', s.task_name),
          ]
        : []),
    ],
  }));
}
