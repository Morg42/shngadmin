import { DestroyRef, Directive, DOCUMENT, inject, OnInit, output } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Dialog } from 'primeng/dialog';
import { ZIndexUtils } from 'primeng/utils';
import { DialogPaneDirective } from './dialog-pane.directive';

/** `<input>` types that take free text and treat Enter as "done with this field". */
const TEXT_INPUT_TYPES: ReadonlySet<string> = new Set([
  'text',
  'password',
  'number',
  'email',
  'search',
  'url',
  'tel',
]);

/** Marks the element that gets the focus when the dialog opens. Not `autofocus`:
 *  PrimeNG's pAutoFocus sets `autofocus="true"` on its own buttons, selects and
 *  toggles whenever their autofocus input is unset. */
const INITIAL_FOCUS_SELECTOR = '[data-dialog-focus]:not([disabled])';

/** True for an enabled, editable, tabbable single-line text input. */
function isTextField(el: Element): el is HTMLInputElement {
  return (
    el instanceof HTMLInputElement &&
    TEXT_INPUT_TYPES.has(el.type) &&
    !el.disabled &&
    !el.readOnly &&
    el.tabIndex >= 0 &&
    !el.closest('[hidden],[aria-hidden="true"]')
  );
}

/** True while a combobox (p-select, p-autoComplete) shows its option list -
 *  Enter/Escape then belong to the list, not to the dialog. */
function isExpandedCombobox(target: EventTarget | null): boolean {
  return target instanceof Element && target.getAttribute('aria-expanded') === 'true';
}

/**
 * Keyboard behaviour shared by every `<p-dialog>` of the app, so dialogs work
 * without the mouse. Applies to each p-dialog of a component that imports it
 * (the selector is the dialog itself); a spec enforces that every component
 * importing PrimeNG's Dialog imports this directive too.
 *
 * Enter in a single-line text input of the dialog moves the focus to the next
 * such input (text selected, as with Tab). In the last one it emits
 * `dialogSubmit`; the template binds the dialog's primary action there, with
 * its own enabled-check (`(dialogSubmit)="addEnabled && add()"`). Inputs that
 * are disabled, read-only or not text (checkbox, toggle), textareas and
 * editors are skipped and keep their native Enter.
 *
 * Escape closes the dialog even when `[closable]="false"` (PrimeNG only binds
 * its own Escape handler for closable dialogs), the same way PrimeNG would:
 * `Dialog.close()` emits `visibleChange(false)`, so cleanup on cancel belongs
 * in a `(visibleChange)` handler. `[closeOnEscape]="false"` opts out. Only the
 * topmost dialog reacts, same z-index rule as PrimeNG's own handler.
 *
 * Neither key is handled while the focused element is a combobox with an open
 * option list, or with a modifier key held. Keys are inspected in the capture
 * phase - before the widgets' own handlers, which may call preventDefault()
 * on every Escape (p-autoComplete does) or close their list first.
 *
 * Focus on show: the first enabled `data-dialog-focus` element of the dialog gets
 * the focus; without one, PrimeNG's default (first focusable element of the
 * content, then footer, then header) applies. A static `[focusOnShow]="false"`
 * disables both, for dialogs that focus on their own.
 *
 * Also applies DialogPaneDirective, which lets the browser's back close the
 * dialog on phones.
 */
@Directive({
  // eslint-disable-next-line @angular-eslint/directive-selector -- applies to every p-dialog of an importing component, no opt-in attribute
  selector: 'p-dialog',
  hostDirectives: [
    { directive: DialogPaneDirective, inputs: ['visible', 'fullScreenOnPhone', 'formValue'] },
  ],
})
export class DialogKeysDirective implements OnInit {
  private readonly dialog = inject(Dialog);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  /** Enter in the dialog's last text field. */
  readonly dialogSubmit = output<void>();

  private focusOnShow = true;
  private listening = false;

  private readonly onKeydown = (event: KeyboardEvent): void => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    const container = this.dialog.container();
    if (!container || isExpandedCombobox(event.target)) return;
    if (event.key === 'Enter') {
      this.onEnter(event, container);
    } else if (event.key === 'Escape') {
      this.onEscape(event, container);
    }
  };

  /** Takes over PrimeNG's focus-on-show (read once - inputs are set before
   *  ngOnInit) so `data-dialog-focus` can win over the first focusable element. */
  ngOnInit(): void {
    this.focusOnShow = this.dialog.focusOnShow;
    this.dialog.focusOnShow = false;
    this.dialog.onShow.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.listen(true);
      if (this.focusOnShow) this.focusInitial();
    });
    this.dialog.onHide
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.listen(false));
    this.destroyRef.onDestroy(() => this.listen(false));
  }

  private listen(on: boolean): void {
    if (on === this.listening) return;
    this.listening = on;
    if (on) {
      this.document.addEventListener('keydown', this.onKeydown, true);
    } else {
      this.document.removeEventListener('keydown', this.onKeydown, true);
    }
  }

  private focusInitial(): void {
    const preferred = this.dialog.container()?.querySelector<HTMLElement>(INITIAL_FOCUS_SELECTOR);
    if (preferred) {
      preferred.focus();
    } else {
      this.dialog.focus();
    }
  }

  private onEnter(event: KeyboardEvent, container: HTMLElement): void {
    const target = event.target;
    if (!(target instanceof Element) || !container.contains(target) || !isTextField(target)) {
      return;
    }
    const fields = Array.from(container.querySelectorAll('input')).filter(isTextField);
    const next = fields[fields.indexOf(target) + 1];
    event.preventDefault();
    if (next) {
      next.focus();
      next.select();
    } else {
      this.dialogSubmit.emit();
    }
  }

  private onEscape(event: KeyboardEvent, container: HTMLElement): void {
    if (this.dialog.closable || !this.dialog.closeOnEscape) return;
    if (parseInt(container.style.zIndex, 10) !== ZIndexUtils.getCurrent()) return;
    this.dialog.close(event);
  }
}
