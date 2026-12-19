import {
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
  Injectable,
  Injector,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { Pane } from '../models/pane';
import { PaneLocationStrategy } from './pane-location-strategy';
import { ViewportService } from './viewport.service';

/** Key in history.state: how many panes are open at that history entry. */
const DEPTH_KEY = 'paneDepth';

/**
 * Makes the browser's back (button, gesture, key) close the topmost open pane
 * on phones. On wider screens panes do not touch the history.
 *
 * Every open pane owns one history entry above the entry of its page. The
 * history only answers asynchronously, so opening and closing panes just
 * changes the list here, and syncHistory() moves the history to the matching
 * depth afterwards, whichever way the panes were closed.
 *
 * Forward opens the panes again that back has closed. The browser has already
 * shown the previous screen when it reports a back step, so a pane with
 * unsaved input closes like any other and becomes the draft, which
 * DraftNoticeComponent offers to resume.
 *
 * Back steps between entries of one page are kept from the router, which
 * would navigate to the page again.
 */
@Injectable({ providedIn: 'root' })
export class PaneStackService {
  private readonly viewport = inject(ViewportService);
  private readonly window = inject(DOCUMENT).defaultView!;

  /** Open panes, the topmost last. */
  private panes: Pane[] = [];
  /** Path of the page the router shows. */
  private pagePath = this.window.location.pathname;
  /** Panes closed by back that forward leads to, the next one last. */
  private closedByBack: Pane[] = [];
  /** Pane that back has closed with unsaved input. */
  private readonly draft = signal<Pane | undefined>(undefined);
  readonly hasDraft = computed(() => this.draft() !== undefined);
  private readonly open = signal(false);
  /** True while a pane covers the page. */
  readonly anyOpen = this.open.asReadonly();
  private syncScheduled = false;
  /** True from this service's own history.go() until the history has moved. */
  private ownStepPending = false;

  constructor() {
    const locationStrategy = inject(PaneLocationStrategy);
    locationStrategy.interceptor = () => this.onHistoryStep();
    inject(DestroyRef).onDestroy(() => (locationStrategy.interceptor = undefined));
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.onPageChange());
  }

  /** Tracks the pane until the component or directive owning *injector* is destroyed. */
  register(pane: Pane, injector: Injector): void {
    effect(
      () => {
        const open = this.viewport.phone() && pane.open();
        pane.query?.();
        untracked(() => (open ? this.add(pane) : this.remove(pane)));
      },
      { injector },
    );
    injector.get(DestroyRef).onDestroy(() => {
      this.remove(pane);
      if (this.closedByBack.includes(pane)) this.forgetClosed();
    });
  }

  /** Same as the browser's back; for back buttons inside a pane. */
  back(): void {
    this.window.history.back();
  }

  /** Opens the draft again, with its input. */
  resumeDraft(): void {
    this.draft()?.reopen?.();
  }

  /** Drops the draft. */
  discardDraft(): void {
    this.forgetClosed();
  }

  private add(pane: Pane): void {
    if (!this.panes.includes(pane)) {
      this.panes.push(pane);
      this.forgetClosed();
    }
    this.scheduleSync();
  }

  private remove(pane: Pane): void {
    if (this.panes.includes(pane)) {
      this.panes = this.panes.filter((p) => p !== pane);
      this.forgetClosed();
      this.scheduleSync();
    }
  }

  private forgetClosed(): void {
    this.closedByBack = [];
    this.draft.set(undefined);
  }

  private onPageChange(): void {
    this.pagePath = this.window.location.pathname;
    this.ownStepPending = false;
    this.forgetClosed();
    const open = this.panes;
    this.panes = [];
    this.open.set(false);
    open.forEach((pane) => pane.close());
  }

  /** Handles a step between panes of the shown page; false leaves it to the router. */
  private onHistoryStep(): boolean {
    const betweenPanes =
      this.ownStepPending ||
      this.panes.length > 0 ||
      (this.viewport.phone() && this.historyDepth() > 0);
    if (!betweenPanes || this.window.location.pathname !== this.pagePath) return false;

    if (this.ownStepPending) {
      this.ownStepPending = false;
    } else {
      this.closeAbove(this.historyDepth());
      this.reopenUpTo(this.historyDepth());
    }
    this.scheduleSync();
    return true;
  }

  private closeAbove(depth: number): void {
    while (this.panes.length > depth) {
      const pane = this.panes.pop()!;
      if (pane.reopen && pane.hasUnsavedChanges?.()) {
        this.draft.set(pane);
      }
      this.closedByBack.push(pane);
      pane.close();
    }
  }

  private reopenUpTo(depth: number): void {
    while (this.panes.length < depth && this.closedByBack.at(-1)?.reopen) {
      const pane = this.closedByBack.pop()!;
      if (pane === this.draft()) {
        this.draft.set(undefined);
      }
      this.panes.push(pane);
      pane.reopen!();
    }
  }

  private historyDepth(): number {
    const state = this.window.history.state as Record<string, unknown> | null;
    return Number(state?.[DEPTH_KEY] ?? 0);
  }

  private scheduleSync(): void {
    if (this.syncScheduled) return;
    this.syncScheduled = true;
    queueMicrotask(() => {
      this.syncScheduled = false;
      this.open.set(this.panes.length > 0);
      this.syncHistory();
    });
  }

  private syncHistory(): void {
    if (this.ownStepPending) return;
    const { history, location } = this.window;
    const depth = this.historyDepth();
    if (depth > this.panes.length) {
      this.ownStepPending = true;
      history.go(this.panes.length - depth);
      return;
    }
    for (const [index, pane] of this.panes.entries()) {
      const url = location.pathname + (pane.query?.() ?? location.search);
      const state = { ...(history.state as object | null), [DEPTH_KEY]: index + 1 };
      if (index >= depth) {
        history.pushState(state, '', url);
      } else if (index === this.panes.length - 1) {
        history.replaceState(state, '', url);
      }
    }
  }
}
