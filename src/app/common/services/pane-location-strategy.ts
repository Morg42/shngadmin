import { LocationChangeListener, PathLocationStrategy } from '@angular/common';
import { Injectable } from '@angular/core';

/**
 * Location strategy of the app. Lets PaneStackService keep the history steps
 * between panes of one page from the router.
 */
@Injectable({ providedIn: 'root' })
export class PaneLocationStrategy extends PathLocationStrategy {
  /** Called for every history step; true keeps the step from the router. */
  interceptor: (() => boolean) | undefined;

  override onPopState(listener: LocationChangeListener): void {
    super.onPopState((event) => {
      if (!this.interceptor?.()) {
        listener(event);
      }
    });
  }
}
