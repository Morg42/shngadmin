import { ListRecord, RecordGroup } from '../../common/models/record-list';
import { ThreadInfo } from '../../common/models/thread-info';
import { Translate } from '../../common/utils/translate.utils';

/** Runtime as '7.5 s' below one minute, else '3 min 7 s'. */
export function formatRuntime(seconds: number): string {
  if (seconds < 60) {
    return `${seconds.toFixed(1)} s`;
  }
  return `${Math.floor(seconds / 60)} min ${Math.floor(seconds % 60)} s`;
}

/** Id of a thread in the list; `id` alone is a text like "(14 threads)" for thread pools. */
export function threadRecordId(thread: ThreadInfo): string {
  return `${thread.name} ${thread.id}`;
}

function threadRecord(thread: ThreadInfo, translate: Translate): ListRecord {
  const { task } = thread;
  return {
    id: threadRecordId(thread),
    name: thread.name,
    note:
      task && task.cancel_requested !== null
        ? translate('THREADS.CANCEL_PENDING', { count: task.cancel_requests })
        : undefined,
    value: task && formatRuntime(task.runtime),
    fields: [
      ...(task
        ? [
            { label: translate('THREADS.TYPE'), value: task.type },
            {
              label: translate('THREADS.RUNTIME'),
              value: formatRuntime(task.runtime),
              tone: task.overdue ? ('warning' as const) : undefined,
            },
          ]
        : []),
      { label: translate('THREADS.THREAD-ID'), value: String(thread.id) },
      { label: translate('THREADS.SYSTEM-PID'), value: String(thread.native_id || '-') },
      { label: translate('THREADS.ACTIVE'), value: translate(String(thread.alive)) },
    ],
  };
}

/**
 * Groups the threads: those running a scheduler task first, then the others.
 *
 * @param threads entries of /api/threads
 * @param total number of threads, including those in pools
 * @param translate translation function
 * @returns the non-empty groups
 */
export function threadRecordGroups(
  threads: readonly ThreadInfo[],
  total: number,
  translate: Translate,
): RecordGroup[] {
  const records = (list: readonly ThreadInfo[]) => list.map((t) => threadRecord(t, translate));
  return [
    {
      heading: translate('THREADS.RUNNING_TASKS'),
      records: records(threads.filter((t) => t.task)),
    },
    {
      heading: `${translate('THREADS.THREAD')} (${translate('THREADS.TOTAL')}: ${total})`,
      records: records(threads.filter((t) => !t.task)),
    },
  ].filter((group) => group.records.length > 0);
}
