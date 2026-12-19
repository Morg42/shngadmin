import { ListRecord, RecordField } from '../../common/models/record-list';
import { Translate } from '../../common/utils/translate.utils';

/** Path of an item and its latest data from the stream. */
export type MonitoredItem = [string, Record<string, unknown>];

/**
 * Builds the record of a monitored item.
 *
 * @param item path and data; the data is empty until the first answer
 * @param translate translation function
 * @param formatTime formats a timestamp of the API
 */
export function monitoredItemRecord(
  [path, data]: MonitoredItem,
  translate: Translate,
  formatTime: (datetime: string) => string,
): ListRecord {
  const text = (value: unknown): string =>
    typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '');
  const time = (value: unknown): string => (typeof value === 'string' ? formatTime(value) : '');
  const field = (key: string, value: string): RecordField => ({ label: translate(key), value });
  return {
    id: path,
    name: path,
    note: time(data['last_change']) || undefined,
    value: text(data['value']),
    fields: [
      field('ITEMS.VALUE', text(data['value'])),
      field('ITEMS.LAST CHANGE', time(data['last_change'])),
      field('ITEMS.CHANGE BY', text(data['last_change_by'])),
      field('ITEMS.LAST UPDATE', time(data['last_update'])),
      field('ITEMS.UPDATE BY', text(data['last_update_by'])),
    ],
  };
}
