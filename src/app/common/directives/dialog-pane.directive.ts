import {
  booleanAttribute,
  DestroyRef,
  Directive,
  DOCUMENT,
  effect,
  inject,
  Injector,
  input,
  OnInit,
  runInInjectionContext,
  untracked,
} from '@angular/core';
import { Dialog } from 'primeng/dialog';
import { PaneStackService } from '../services/pane-stack.service';
import { ViewportService } from '../services/viewport.service';
import { injectTranslate } from '../utils/translate.utils';

/** Styled in styles.css: fills the screen on phones, the close button becomes a back arrow. */
const FULL_SCREEN_CLASS = 'shng-pane-dialog';

/**
 * Makes a `<p-dialog>` a pane: on phones the browser's back closes the dialog
 * instead of leaving the page. Every dialog gets this through
 * DialogKeysDirective.
 *
 * `fullScreenOnPhone` is for dialogs that are a screen of their own, such as
 * forms; confirmations stay small.
 *
 * Forward opens a full-screen dialog again. A form binds its current input as
 * `formValue`: if that differs from what it was when the dialog opened, back
 * leaves it as a draft, see PaneStackService. So the form must only reset its
 * fields in its own open(), not when `visible` becomes true.
 */
@Directive()
export class DialogPaneDirective implements OnInit {
  private readonly dialog = inject(Dialog);
  private readonly panes = inject(PaneStackService);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly phone = inject(ViewportService).phone;

  /** Bound together with the dialog's own `visible`. */
  readonly visible = input<boolean | undefined>(false);
  readonly fullScreenOnPhone = input(false, { transform: booleanAttribute });

  /** Returns the user's input; has to be JSON serialisable. */
  readonly formValue = input<() => unknown>();

  /** formValue as JSON when the dialog opened. */
  private initialForm: string | undefined;
  /** True while reopen() shows the dialog, whose input may already differ from initialForm. */
  private reopening = false;

  constructor() {
    effect(() => {
      if (this.visible()) {
        untracked(() => {
          if (!this.reopening) this.initialForm = this.serializeForm();
          this.reopening = false;
        });
      }
    });
  }

  ngOnInit(): void {
    if (this.fullScreenOnPhone()) {
      const closable = this.dialog.closable;
      const closeLabel = this.dialog.closeAriaLabel;
      const translate = runInInjectionContext(this.injector, injectTranslate);
      effect(
        () => {
          this.dialog.closable = closable || this.phone();
          this.dialog.closeAriaLabel = this.phone() ? translate()('BUTTON.BACK') : closeLabel;
        },
        { injector: this.injector },
      );
      this.dialog.styleClass = [this.dialog.styleClass, FULL_SCREEN_CLASS]
        .filter(Boolean)
        .join(' ');
    }
    this.panes.register(
      {
        open: () => this.visible() === true,
        hasUnsavedChanges: () => this.hasUnsavedChanges(),
        close: () => this.dialog.close(new Event('back')),
        reopen: this.fullScreenOnPhone() ? () => this.reopen() : undefined,
      },
      this.injector,
    );
    if (this.fullScreenOnPhone()) {
      this.document.addEventListener('click', this.onClick, { capture: true });
      this.destroyRef.onDestroy(() =>
        this.document.removeEventListener('click', this.onClick, { capture: true }),
      );
    }
  }

  private reopen(): void {
    this.reopening = true;
    this.dialog.visibleChange.emit(true);
  }

  private hasUnsavedChanges(): boolean {
    const focused = this.document.activeElement;
    if (focused instanceof HTMLElement && this.dialog.container()?.contains(focused)) {
      focused.blur(); // number fields write input without key events to the model only on blur
    }
    return this.serializeForm() !== this.initialForm;
  }

  private serializeForm(): string | undefined {
    const formValue = this.formValue();
    return formValue && JSON.stringify(formValue());
  }

  /** Sends the back arrow the same way as the browser's back. */
  private readonly onClick = (event: Event): void => {
    const arrow =
      event.target instanceof Element ? event.target.closest('.p-dialog-close-button') : null;
    if (arrow && this.phone() && this.dialog.container()?.contains(arrow)) {
      event.stopPropagation();
      this.panes.back();
    }
  };
}
