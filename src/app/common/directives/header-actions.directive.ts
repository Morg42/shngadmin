import {
  DestroyRef,
  Directive,
  effect,
  inject,
  TemplateRef,
  untracked,
  ViewContainerRef,
} from '@angular/core';
import { HeaderActionsService } from '../services/header-actions.service';
import { ViewportService } from '../services/viewport.service';

/**
 * Buttons of a page: shown where they are written, on phones in the header row
 * of the menu bar instead. Only for buttons with an icon everybody knows (add,
 * reload, save), since the header row shows no labels.
 *
 * On phones the buttons are in the view of the menu bar, so a click does not
 * refresh the page: handlers have to change signals, not plain fields.
 */
@Directive({ selector: '[appHeaderActions]' })
export class HeaderActionsDirective {
  private readonly template = inject<TemplateRef<unknown>>(TemplateRef);
  private readonly container = inject(ViewContainerRef);
  private readonly header = inject(HeaderActionsService);
  private readonly phone = inject(ViewportService).phone;

  constructor() {
    effect(() => {
      const phone = this.phone();
      untracked(() => {
        this.container.clear();
        this.header.remove(this.template);
        if (phone) {
          this.header.add(this.template);
        } else {
          this.container.createEmbeddedView(this.template);
        }
      });
    });
    inject(DestroyRef).onDestroy(() => this.header.remove(this.template));
  }
}
