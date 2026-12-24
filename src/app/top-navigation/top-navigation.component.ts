import { NgOptimizedImage, NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  OnInit,
  Renderer2,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import {
  IsActiveMatchOptions,
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
} from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { filter } from 'rxjs/operators';
import { NavigationSection } from '../common/models/navigation';
import { AppConfigService } from '../common/services/app-config.service';
import { AuthService } from '../common/services/auth.service';
import { HeaderActionsService } from '../common/services/header-actions.service';
import { HelpLinksService } from '../common/services/help-links.service';
import { LogService } from '../common/services/log.service';
import { PaneStackService } from '../common/services/pane-stack.service';
import { ServerApiService } from '../common/services/server-api.service';
import { SharedService } from '../common/services/shared.service';
import { ThemeService } from '../common/services/theme.service';
import { ViewportService } from '../common/services/viewport.service';
import { locatePage, NAVIGATION } from '../navigation';

@Component({
  selector: 'app-top-navigation',
  templateUrl: './top-navigation.component.html',
  styleUrls: ['./top-navigation.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgOptimizedImage, NgTemplateOutlet, RouterLink, RouterLinkActive, TranslatePipe],
})
export class TopNavigationComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly injector = inject(Injector);
  private translate = inject(TranslateService);
  public shared = inject(SharedService);
  private dataServiceServer = inject(ServerApiService);
  protected router = inject(Router);
  public authService = inject(AuthService);
  private titleService = inject(Title);
  private appConfig = inject(AppConfigService);
  private readonly helpLinks = inject(HelpLinksService);
  private readonly log = inject(LogService);
  private readonly renderer = inject(Renderer2);
  private readonly el = inject(ElementRef);
  protected theme = inject(ThemeService);

  private readonly drawerEl = viewChild.required<ElementRef<HTMLElement>>('drawer');
  private readonly topnavEl = viewChild.required<ElementRef<HTMLElement>>('topnav');

  protected readonly navigation = NAVIGATION;
  /** Active state of a page entry: by path, whatever tab or selection the URL holds. */
  protected readonly byPath: IsActiveMatchOptions = {
    paths: 'exact',
    queryParams: 'ignored',
    matrixParams: 'ignored',
    fragment: 'ignored',
  };
  readonly loggedIn = signal(false);
  readonly loginRequired = signal(false);

  isTouchDevice = false;

  /** Current URL as a signal; drives the context-sensitive Help link.
   *  Replaces the old NavigationEnd->markForCheck subscription: the Help
   *  getters read this signal, so navigation refreshes them under OnPush. */
  private readonly currentUrl = signal('/');

  protected readonly phone = inject(ViewportService).phone;
  protected readonly headerActions = inject(HeaderActionsService);
  protected readonly panes = inject(PaneStackService);
  /** Page and tab that the URL shows. */
  protected readonly location = computed(() => locatePage(this.currentUrl()));

  constructor() {
    this.log.log('TopNavigationComponent - constructor()');
  }

  ngOnInit() {
    this.log.log('TopNavigationComponent.ngOnInit() entered');

    this.currentUrl.set(this.router.url);
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.currentUrl.set(this.router.url));

    // One-shot initialisation: ensure a login (anonymous or otherwise) has
    // settled, then load server config, set up translate. After this the
    // component reacts purely via observables.
    //
    // ensureLoggedIn() must run FIRST: getServerinfo() hits
    // /api/server/info, which requires a valid auth token (unlike
    // /api/server/, the basic-info call APP_INITIALIZER already made).
    // Calling it before a token exists previously worked only by accident,
    // on a reload that reused a still-valid token left over in
    // sessionStorage from an earlier anonymous login in the same tab - on a
    // genuinely fresh session (e.g. after closing the browser, which clears
    // sessionStorage) it fired unauthenticated, the backend silently
    // dropped every field of the response (developer_mode included, no
    // error - see modules/admin/api_server.py's authentication_needed
    // handling), and nothing ever retried it. authGuard now also calls
    // ensureLoggedIn() before activating a route when login isn't required;
    // that and this share the same in-flight request rather than each
    // firing their own anonymous login.
    this.log.log('signIn');
    this.authService
      .ensureLoggedIn()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result: boolean) => {
        this.log.log('Anonymous login:', { result });
        // loggedIn$ will fire from AuthService.login() on success,
        // which updates loggedIn via the subscription below.

        this.dataServiceServer
          .getServerinfo()
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe(() => {
            this.isTouchDevice = !this.appConfig.clickDropdownHeader;
            this.theme.applyServerDefault();

            this.setTitle(this.translate.instant('SmartHomeNG'));
          });
      });

    // Sync loggedIn / loginRequired whenever auth state changes.
    this.authService.loggedIn$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((loggedIn) => {
      this.loggedIn.set(loggedIn);
      this.loginRequired.set(this.authService.loginRequired());
    });

    // Keep the toggle's own icon/label in sync — ThemeService can be changed
    // from applyServerDefault() above (async, after this component's own
    // click-triggered checks have already run) or, in principle, from
    // elsewhere entirely. Uses detectChanges() rather than markForCheck():
    // this fires from deep inside the getServerinfo()/login() async chain,
    // where relying on some later ambient zone tick to actually flush the
    // dirty flag is not reliable — verified live that the icon can stay
    // stale (still showing the old theme) after markForCheck() alone here,
    // even though the DOM's dark-mode class and ThemeService's own state
    // are already correct at that point.
    this.theme.darkMode$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.cdr.detectChanges();
    });

    this.log.log('TopNavigationComponent.ngOnInit() leaving');
  }

  // Label of the section whose dropdown is currently forced open (touch mode).
  openMenuLabel: string | null = null;

  // Side-drawer state (mobile ≤980px)
  drawerOpen = false;
  drawerOpenSections = new Set<string>();

  public setTitle(newTitle: string) {
    this.titleService.setTitle(newTitle);
  }

  toggleDrawer() {
    this.drawerOpen = !this.drawerOpen;
    if (this.drawerOpen) {
      const path = this.location().page?.path ?? this.location().parent;
      const section = this.navigation.find((s) => s.pages.some((page) => page.path === path));
      if (section) this.drawerOpenSections.add(section.label);
      afterNextRender(() => this.scrollDrawerToCurrentPage(), { injector: this.injector });
    } else {
      this.drawerOpenSections.clear();
    }
  }

  /** Centres the entry of the current page in the drawer, or its open section on sub-pages. */
  private scrollDrawerToCurrentPage(): void {
    const drawer = this.drawerEl().nativeElement;
    const entry =
      drawer.querySelector(':scope > a.active, .drawer-section-items a.active') ??
      drawer.querySelector('.drawer-section.open');
    if (!entry) return;
    const { top, height } = entry.getBoundingClientRect();
    const offset = top - drawer.getBoundingClientRect().top;
    drawer.scrollTop += offset - (drawer.clientHeight - height) / 2;
  }

  /** Leaves a sub-page: to where the user came from, or to the page above it after a direct start. */
  protected leaveSubPage(parent: string): void {
    const state = history.state as { navigationId?: number } | null;
    if ((state?.navigationId ?? 1) > 1) {
      history.back();
    } else {
      void this.router.navigateByUrl(parent, { replaceUrl: true });
    }
  }

  closeDrawer() {
    this.drawerOpen = false;
    this.drawerOpenSections.clear();
  }

  toggleDrawerSection(label: string) {
    const wasOpen = this.drawerOpenSections.has(label);
    this.drawerOpenSections.clear();
    if (!wasOpen) {
      this.drawerOpenSections.add(label);
    }
  }

  enableDropdownMenu() {
    this.el.nativeElement.querySelectorAll('.dropdown-content-hidden').forEach((x: Element) => {
      this.renderer.removeClass(x, 'dropdown-content-hidden');
      this.renderer.addClass(x, 'dropdown-content');
    });
  }

  disableResponsiveMenu(section: NavigationSection, hideDropdown = true) {
    this.closeTouchDropdown();

    const m = this.topnavEl()?.nativeElement;
    if (!m) return;

    this.renderer.removeClass(m, 'responsive');

    if (hideDropdown) {
      const x: Element | null = this.el.nativeElement.querySelector(
        `[data-section="${section.label}"]`,
      );
      if (!x) return;
      this.renderer.removeClass(x, 'dropdown-content');
      this.renderer.addClass(x, 'dropdown-content-hidden');
    }
  }

  onMenuHeaderClick(section: NavigationSection) {
    if (this.isTouchDevice) {
      if (this.openMenuLabel === section.label) {
        // Second tap while dropdown is open → navigate to first sub-item
        void this.router.navigateByUrl(section.pages[0].path);
        this.closeTouchDropdown();
      } else {
        // First tap → open this dropdown, close any other
        this.closeTouchDropdown();
        const el: Element | null = this.el.nativeElement.querySelector(
          `[data-section="${section.label}"]`,
        );
        if (el) this.renderer.addClass(el, 'dropdown-touch-open');
        this.openMenuLabel = section.label;
      }
    } else {
      // Desktop: dropdown was visible via hover → navigate to first sub-item
      void this.router.navigateByUrl(section.pages[0].path);
      this.disableResponsiveMenu(section, false);
    }
  }

  private closeTouchDropdown() {
    this.el.nativeElement
      .querySelectorAll('.dropdown-touch-open')
      .forEach((x: Element) => this.renderer.removeClass(x, 'dropdown-touch-open'));
    this.openMenuLabel = null;
  }

  logout() {
    if (this.loggedIn() && this.loginRequired()) {
      this.router.navigate(['/login']);
      this.authService.logout();
      this.authService.endWebifSession();
    }
  }

  get helpLocalAvailable(): boolean {
    return this.appConfig.helpLocalAvailable;
  }

  // The develop-branch docs are only relevant if the running instance is
  // actually on unreleased code — independent of developer mode, which
  // just controls exposure of advanced/riskier UI controls.
  get nonMasterBranch(): boolean {
    return this.appConfig.coreBranch !== 'master' || this.appConfig.pluginsBranch !== 'master';
  }

  /** First segment of the URL, such as 'items'. */
  private get route(): string {
    return this.currentUrl().split('/')[1];
  }

  get helpUrlOfficial(): string {
    return this.helpLinks.official(this.route);
  }

  get helpUrlLocal(): string {
    return this.helpLinks.local(this.route);
  }

  get helpUrlDev(): string {
    return this.helpLinks.develop(this.route);
  }

  get helpUrl(): string {
    return this.helpLinks.best(this.route);
  }
}
