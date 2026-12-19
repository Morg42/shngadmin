import { DOCUMENT, inject, Injectable, signal } from '@angular/core';

/** Same limit as the phone breakpoint in styles.css. */
const PHONE_QUERY = '(max-width: 600px)';

/** Viewport class of the browser window, for behaviour that CSS media queries cannot express. */
@Injectable({ providedIn: 'root' })
export class ViewportService {
  private readonly query =
    typeof window.matchMedia === 'function' ? window.matchMedia(PHONE_QUERY) : undefined;
  private readonly isPhone = signal(this.query?.matches ?? false);

  /** True while the window is phone-sized; follows resizing and rotation. */
  readonly phone = this.isPhone.asReadonly();

  private readonly document = inject(DOCUMENT);
  private readonly root = this.document.documentElement;

  constructor() {
    this.query?.addEventListener('change', (event) => this.isPhone.set(event.matches));
    window.visualViewport?.addEventListener('scroll', () => this.publishVisibleArea());
    window.visualViewport?.addEventListener('resize', () => {
      this.publishVisibleArea();
      this.revealFocusedField();
    });
    this.document.addEventListener('focusin', () => this.revealFocusedField());
  }

  /**
   * Scrolls the focused field of a dialog into the part that the keyboard
   * leaves free: Safari does so before the dialog gets smaller. A field with
   * suggestions goes to the top, since its list opens below it.
   */
  private revealFocusedField(): void {
    if (!this.root.style.getPropertyValue('--visible-height')) return;
    const field = this.document.activeElement?.closest('.p-dialog :is(input, textarea)');
    field?.scrollIntoView({ block: field.closest('.p-autocomplete') ? 'start' : 'nearest' });
  }

  /**
   * Sets --visible-top and --visible-height in CSS while an on-screen keyboard
   * covers a part of the page. iOS does not shrink the page for the keyboard
   * but scrolls it, so elements with a fixed position move out of sight.
   */
  private publishVisibleArea(): void {
    const { scale, offsetTop, height } = window.visualViewport!;
    const covered = scale === 1 && height < this.root.clientHeight - 1;
    this.setProperty('--visible-top', covered ? offsetTop : undefined);
    this.setProperty('--visible-height', covered ? height : undefined);
  }

  private setProperty(name: string, pixels: number | undefined): void {
    if (pixels === undefined) {
      this.root.style.removeProperty(name);
    } else {
      this.root.style.setProperty(name, `${pixels}px`);
    }
  }
}
