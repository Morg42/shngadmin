/** The value changes of one item. */
export interface ItemTopic {
  path: string;
}

/** State of an item as the stream sends it: once on subscribing, then on every update. */
export interface ItemState {
  value: unknown;
  last_change: string;
  last_change_by: string;
  last_update: string;
  last_update_by: string;
  last_value: unknown;
}

/** The recorded values of one item, averaged to `count` points over `period` (e.g. `24h`) up to now. */
export interface SeriesTopic {
  item: string;
  period: string;
  count: number;
}

/** Point of a series: time in ms, value, and the time as display text. */
export type SeriesEntry = [number, number, { date: string; time: string }];
