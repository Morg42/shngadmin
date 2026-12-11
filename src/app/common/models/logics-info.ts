/** What a trigger does while the same logic is still running (logic.yaml `on_overlap`). */
export type LogicOverlapPolicy = 'parallel' | 'skip' | 'rerun_last';

/** Allowed `on_overlap` values. */
export const LOGIC_OVERLAP_POLICIES: readonly LogicOverlapPolicy[] = [
  'parallel',
  'skip',
  'rerun_last',
];

/** `on_overlap` of a logic that does not set it. */
export const DEFAULT_LOGIC_OVERLAP_POLICY: LogicOverlapPolicy = 'parallel';

//
// Datatype for <shng-server>:<port>/api/logics
//
export interface LogicsinfoType {
  crontab: string | string[] | null;
  cycle: string | null;
  /** Seconds a run may take before a warning is logged; null/undefined = global default, 0 = off. */
  runtime_warn?: number | null;
  /** Seconds after which a run is cancelled automatically; null/undefined = never. */
  runtime_cancel?: number | null;
  /** Overlap policy; null/undefined = `DEFAULT_LOGIC_OVERLAP_POLICY`. */
  on_overlap?: LogicOverlapPolicy | null;
  enabled: boolean;
  filename: string;
  last_run: string;
  logictype: string;
  group?: string[] | string | null;
  name: string;
  logic_description?: string;
  description?: string;
  /** Item paths that trigger the logic. */
  watch_item_list?: string[];
  next_exec: string;
  pathname: string;
  userlogic: boolean;
  visu_acl: string;
  /** Item paths that trigger the logic. */
  watch_item: string[];
}

export interface LogicsGroupType {
  name?: string;
  title: string;
  description: string;
  unknown?: boolean; // true when group name is not defined in logic_groups.yaml
}
