import { computed, Injectable, signal, TemplateRef } from '@angular/core';

/** Buttons that the shown page puts into the header row on phones, see HeaderActionsDirective. */
@Injectable({ providedIn: 'root' })
export class HeaderActionsService {
  private readonly templates = signal<readonly TemplateRef<unknown>[]>([]);

  /** Template of the current buttons; the latest one wins while pages change. */
  readonly current = computed(() => this.templates().at(-1));

  add(template: TemplateRef<unknown>): void {
    this.templates.update((all) => [...all, template]);
  }

  remove(template: TemplateRef<unknown>): void {
    this.templates.update((all) => all.filter((t) => t !== template));
  }
}
