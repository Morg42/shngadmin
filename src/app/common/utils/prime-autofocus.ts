import { AutoFocus } from 'primeng/autofocus';

/**
 * Keeps PrimeNG's toggles, selects and buttons from taking the focus unasked.
 *
 * They bind `[pAutoFocus]="autofocus"`, which passes `undefined` if the input is
 * unset, and `AutoFocus` writes `autofocus="true"` for anything but `false`. The
 * browser then focuses the first such element of a freshly loaded page.
 */
export function limitAutofocusToRequested(): void {
  const writeAttribute = AutoFocus.prototype.onAfterContentChecked;
  AutoFocus.prototype.onAfterContentChecked = function (this: AutoFocus): void {
    this.autofocus ||= false;
    writeAttribute.call(this);
  };
}
