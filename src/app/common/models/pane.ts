/** A part of a page that fills the screen on phones: a detail view or a dialog. */
export interface Pane {
  /** True while the pane is shown. Reads signals only, so that changes are noticed. */
  readonly open: () => boolean;
  /** Query string that shows the pane again after a reload, e.g. `?select=a.b`. */
  readonly query?: () => string | undefined;
  /** True if the pane holds input that is not saved; it has to keep it until reopen(). */
  readonly hasUnsavedChanges?: () => boolean;
  /** Hides the pane; open() has to become false. */
  close(): void;
  /**
   * Shows the pane again as it was when back closed it. Without it, forward
   * does not lead back into the pane.
   */
  reopen?(): void;
}
