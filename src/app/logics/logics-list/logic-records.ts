import { LogicsGroupType, LogicsinfoType } from '../../common/models/logics-info';
import { ListRecord, RecordField, RecordGroup } from '../../common/models/record-list';
import { Translate } from '../../common/utils/translate.utils';

/** User logics as the list shows them. */
export interface LogicLists {
  user: readonly LogicsinfoType[];
  /** Logics that are configured but not loaded. */
  added: readonly LogicsinfoType[];
  /** Groups in the order of their headings; left out for one list without headings. */
  groups?: readonly LogicsGroupType[];
}

/** Groups of a logic; a logic without groups may have the group ''. */
export function groupNames(logic: LogicsinfoType): string[] {
  return Array.isArray(logic.group) ? logic.group : [logic.group ?? ''];
}

function groupHeading(group: LogicsGroupType, translate: Translate): string {
  if (!group.name) return translate('LOGICS.NOGROUP_TITLE');
  if (group.unknown) return `${group.name} ${translate('LOGICS.UNKNOWN_GROUP')}`;
  return group.title ? `${group.name} - ${group.title}` : group.name;
}

/**
 * Builds the record of a logic.
 *
 * @param logic entry of /api/logics
 * @param translate translation function
 */
export function logicRecord(logic: LogicsinfoType, translate: Translate): ListRecord {
  const crontab = Array.isArray(logic.crontab) ? logic.crontab.join(' | ') : logic.crontab;
  const fields: [string, string | null | undefined][] = [
    ['LOGIC_EDIT.DESCRIPTION', logic.description],
    ['LOGICS.NEXT_EXEC', logic.next_exec],
    ['LOGIC_EDIT.LAST_EXEC', logic.last_run],
    ['LOGICS.CYCLE', logic.cycle],
    ['LOGICS.CRONTAB', crontab],
    ['LOGICS.GROUP', groupNames(logic).filter(Boolean).join(', ')],
    ['LOGICS.FILENAME', logic.filename],
  ];
  const watched = logic.watch_item_list ?? [];
  return {
    id: logic.name,
    name: logic.name,
    note: [logic.description, logic.next_exec].filter(Boolean).join(' · ') || undefined,
    status: logic.enabled
      ? { tone: 'ok', icon: 'fas fa-play-circle', text: translate('LOGICS.ENABLED') }
      : { tone: 'error', icon: 'fas fa-pause-circle', text: translate('LOGICS.DISABLED') },
    fields: fields.flatMap(([label, value]): RecordField[] =>
      value ? [{ label: translate(label), value: String(value) }] : [],
    ),
    sections: watched.length
      ? [
          {
            heading: translate('LOGICS.WATCH_ITEMS'),
            fields: watched.map((value): RecordField => ({ value })),
          },
        ]
      : [],
  };
}

/**
 * Builds the list of user logics. A logic with several groups is below each of
 * their headings.
 *
 * @param lists logics in the order to show them
 * @param translate translation function
 */
export function logicRecordGroups(lists: LogicLists, translate: Translate): RecordGroup[] {
  const records = (logics: readonly LogicsinfoType[]) =>
    logics.map((logic) => logicRecord(logic, translate));
  const loaded: RecordGroup[] = lists.groups?.map((group) => ({
    heading: groupHeading(group, translate),
    records: records(lists.user.filter((l) => groupNames(l).includes(group.name ?? ''))),
  })) ?? [{ records: records(lists.user) }];
  const added: RecordGroup = {
    heading: translate('LOGICS.NEW_LOGICS'),
    records: records(lists.added).map((r) => ({ ...r, status: undefined, muted: true })),
  };
  return [...loaded, added].filter((group) => group.records.length > 0);
}
