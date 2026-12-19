/** Meaning of a state; decides its colour. */
export type RecordTone = 'ok' | 'neutral' | 'warning' | 'error';

/** State of a record, shown as an icon in the list and as text in its details. */
export interface RecordStatus {
  tone: RecordTone;
  /** Classes of the icon font. */
  icon: string;
  text: string;
}

/** Labelled value in the details of a record. */
export interface RecordField {
  /** Left out where the value speaks for itself, e.g. for links. */
  label?: string;
  value: string;
  tone?: RecordTone;
  /** Makes the value a link to an external page. */
  href?: string;
  /** Makes the value a link to a page of the app. */
  route?: string;
}

/** Fields of a record under a common heading. */
export interface RecordSection {
  heading: string;
  fields: readonly RecordField[];
}

/** Table row as phones show it: one line in the list, everything else in its details. */
export interface ListRecord {
  id: string;
  name: string;
  /** Second, smaller line below the name. */
  note?: string;
  /** Shows the line greyed out, e.g. for parts that are not loaded. */
  muted?: boolean;
  status?: RecordStatus;
  /** The one value worth seeing in the list. */
  value?: string;
  fields: readonly RecordField[];
  /** Further fields, shown below *fields*. */
  sections?: readonly RecordSection[];
}

/** Records under a common heading. All texts are translated already. */
export interface RecordGroup {
  heading?: string;
  records: readonly ListRecord[];
}
