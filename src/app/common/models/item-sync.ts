/**
 * Types of the "sync new items from disk" API (GET/POST /api/items/sync).
 * Field names follow the JSON the backend sends.
 */

/** Value of an item attribute as parsed from the item files: a string, or a list as parsed. */
export type ItemSyncAttributeValue = string | unknown[];

/** One attribute whose value differs between the item files and the running item. */
export interface ItemSyncAttributeDelta {
  name: string;
  /** Value in the running item; null = attribute not set. */
  old: ItemSyncAttributeValue | null;
  /** Value in the item files; null = attribute not set. */
  new: ItemSyncAttributeValue | null;
}

/** One entry of the plan; which list it sits in tells its kind. */
export interface ItemSyncChange {
  path: string;
  /** Only filled for changed items, sorted by attribute name. */
  attributes: ItemSyncAttributeDelta[];
  /** Only filled for new and removed items: the subtree below `path`, sorted. */
  descendants: string[];
}

/** A problem found while reading the item files. */
export interface ItemSyncFileError {
  filename: string;
  message: string;
  /** Item path the problem belongs to, when known. */
  path: string | null;
}

/** Response of GET /api/items/sync. Any entry in `errors` makes the backend refuse the apply. */
export interface ItemSyncPlan {
  /** Identifies the plan; send it back unchanged when applying. */
  digest: string;
  errors: ItemSyncFileError[];
  new: ItemSyncChange[];
  changed: ItemSyncChange[];
  removed: ItemSyncChange[];
}

/** A new item root that could not be created. */
export interface ItemSyncCreateError {
  path: string;
  message: string;
}

/** Response of POST /api/items/sync. A partial success is still a successful response. */
export interface ItemSyncResult {
  created: string[];
  /** Items the plan promised that are not live (dropped children, failed roots). */
  not_created: string[];
  errors: ItemSyncCreateError[];
}

/** What went wrong with a sync request; branch on this, not on the message text. */
export type ItemSyncErrorKind =
  /** The item files changed since the plan was loaded. */
  | 'tree_changed'
  /** Another structural item operation is running. */
  | 'busy'
  /** The item files contain errors. */
  | 'parse_errors'
  | 'other';

/** Error of a sync request, classified from the HTTP response. */
export class ItemSyncError extends Error {
  constructor(
    readonly kind: ItemSyncErrorKind,
    message: string,
    /** The file errors of a `parse_errors` failure. */
    readonly fileErrors: ItemSyncFileError[] = [],
  ) {
    super(message);
    this.name = 'ItemSyncError';
  }
}
