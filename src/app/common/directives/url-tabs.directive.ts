import { Directive, effect, inject, input, untracked } from '@angular/core';
import { outputToObservable, takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { Tabs } from 'primeng/tabs';
import { map } from 'rxjs/operators';
import { PageTab } from '../models/navigation';

/**
 * Keeps the chosen tab of a page in the URL (`?tab=<id>`), so that menu
 * entries, links, reload and the browser's back reach it. The values of the
 * tabs are the ids of *appUrlTabs*.
 *
 * Phones have no tab bar for these tabs; they are entries of the drawer there.
 */
@Directive({
  // eslint-disable-next-line @angular-eslint/directive-selector
  selector: 'p-tabs[appUrlTabs]',
  host: { class: 'shng-url-tabs' },
})
export class UrlTabsDirective {
  private readonly tabs = inject(Tabs, { self: true });
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** Tabs of the page, the default one first. */
  readonly appUrlTabs = input.required<readonly PageTab[]>();

  private readonly requested = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('tab'))),
  );

  constructor() {
    effect(() => {
      const tab = this.shownInUrl();
      untracked(() => this.tabs.value.set(tab));
    });
    outputToObservable(this.tabs.value)
      .pipe(takeUntilDestroyed())
      .subscribe((tab) => this.writeUrl(tab));
  }

  /** Id of the tab that the URL asks for; the default tab for unknown ids. */
  private shownInUrl(): string {
    const tabs = this.appUrlTabs();
    return (tabs.find((tab) => tab.id === this.requested()) ?? tabs[0]).id;
  }

  private writeUrl(tab: string | number | undefined): void {
    if (tab === this.shownInUrl()) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === this.appUrlTabs()[0].id ? null : tab },
    });
  }
}
