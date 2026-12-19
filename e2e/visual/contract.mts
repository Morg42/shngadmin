/** Contract between scripts/visual-compare.mts and the Playwright run it starts. */

/** Display modes, in the order they are reported. */
export const MODES = ['phone', 'tablet', 'desktop'] as const;

/** Name of a display mode; also the name of its Playwright project. */
export type Mode = (typeof MODES)[number];

/** Side of the comparison a Playwright run renders. */
export type Side = 'before' | 'after';

/** Environment variables the script passes to the Playwright run. */
export interface VisualEnv {
  /** Folder for images, outcomes and the report. */
  VISUAL_OUT: string;
  /** Side rendered by this run. */
  VISUAL_SIDE: Side;
  /** Address of the dev server serving that side. */
  VISUAL_URL: string;
}

/** Result of one page in one mode on one side. */
export interface Outcome {
  mode: Mode;
  path: string;
  /** `rendered` on the before side; the after side compares and reports `same` or `different`. */
  status: 'rendered' | 'same' | 'different' | 'not-comparable';
  /** Why the page is not comparable, or how it differs. */
  detail?: string;
  /** File names of the images taken. */
  images?: string[];
}
