import { inject, Injectable } from '@angular/core';
import { AppConfigService } from './app-config.service';

// Maps the first URL segment (Angular route) to the matching Sphinx docs
// page under doc/user/source/admin/*.rst.
const HELP_PAGE_BY_ROUTE: Record<string, string> = {
  system: 'system',
  services: 'dienste',
  items: 'items',
  logics: 'logiken',
  schedulers: 'scheduler',
  threads: 'threads',
  plugins: 'plugins',
  scenes: 'scenes',
  logs: 'logs',
};

/** Links to the page of the user docs that describes a section of the admin UI. */
@Injectable({ providedIn: 'root' })
export class HelpLinksService {
  private readonly appConfig = inject(AppConfigService);

  /** Docs of the running instance if it serves them, else the official ones. */
  best(route: string): string {
    return this.appConfig.helpLocalAvailable ? this.local(route) : this.official(route);
  }

  /** Docs of the latest release. */
  official(route: string): string {
    return `https://smarthomeng.github.io/smarthome/admin/${this.page(route)}.html`;
  }

  /** Docs served by the running instance. */
  local(route: string): string {
    return new URL(`help/admin/${this.page(route)}.html`, document.baseURI).toString();
  }

  /** Docs of the develop branch. */
  develop(route: string): string {
    return `https://smarthomeng.github.io/dev_doc/admin/${this.page(route)}.html`;
  }

  private page(route: string): string {
    return HELP_PAGE_BY_ROUTE[route] ?? 'admin';
  }
}
