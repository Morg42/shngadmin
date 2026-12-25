import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { timer } from 'rxjs';
import { UrlTabsDirective } from '../common/directives/url-tabs.directive';
import { AppConfigService } from '../common/services/app-config.service';
import { UserPreferencesService } from '../common/services/user-preferences.service';
import { PAGE_TABS } from '../navigation';

import { saveAs } from 'file-saver';

import { FilesApiService } from '../common/services/files-api.service';
import { HelpLinksService } from '../common/services/help-links.service';
import { LogService } from '../common/services/log.service';
import { ServerApiService } from '../common/services/server-api.service';
import { ServicesApiService } from '../common/services/services-api.service';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ServerInfo } from '../common/models/server-info';
import {
  PullRepoCheck,
  PullRepoName,
  PullRepoResult,
  PullRepoState,
  PullResponse,
  PullStatusResponse,
  PullTarget,
} from '../common/models/server-pull';
import { ServiceStatus } from '../common/models/service-status';
import { SharedService } from '../common/services/shared.service';

import { NgOptimizedImage } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MessageService, PrimeTemplate } from 'primeng/api';
import { Bind } from 'primeng/bind';
import { ButtonDirective } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { FileUpload } from 'primeng/fileupload';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Ripple } from 'primeng/ripple';
import { Select } from 'primeng/select';
import { Tab as Tab_1, TabList, TabPanel, TabPanels, Tabs } from 'primeng/tabs';
import { CodeEditorComponent } from '../common/components/code-editor/code-editor.component';
import { DialogKeysDirective } from '../common/directives/dialog-keys.directive';

export interface CacheEntryType {
  filename: string;
  created: string;
  last_modified: string;
  checked?: boolean;
}

const SERVICE_ICONS: Partial<Record<string, string>> = {
  knx: 'knxd.svg',
  onewire: 'pins_and_ribbon.svg',
  mqtt: 'mqtt_logo.png',
  node_red: 'node-red.png',
  otbr: 'plugin_gateway.svg',
  ebus: 'plugin_interface.svg',
  zigbee2mqtt: 'plugin_protocol.svg',
};

@Component({
  selector: 'app-services',
  templateUrl: './services.component.html',
  styleUrls: ['./services.component.css'],
  encapsulation: ViewEncapsulation.None,
  providers: [],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UrlTabsDirective,
    Bind,
    Tabs,
    TabList,
    Ripple,
    Tab_1,
    TabPanels,
    TabPanel,
    NgOptimizedImage,
    Select,
    FormsModule,
    ButtonDirective,
    CodeEditorComponent,
    InputText,
    Dialog,
    DialogKeysDirective,
    PrimeTemplate,
    FileUpload,
    TranslatePipe,
    Message,
  ],
})
export class ServicesComponent implements OnInit {
  readonly tabs = PAGE_TABS.services;
  private readonly destroyRef = inject(DestroyRef);
  private translate = inject(TranslateService);
  public shared = inject(SharedService);
  private fileService = inject(FilesApiService);
  private dataService = inject(ServicesApiService);
  private readonly messageService = inject(MessageService);
  private dataServiceServer = inject(ServerApiService);
  private titleService = inject(Title);
  protected appConfig = inject(AppConfigService);
  private userPrefs = inject(UserPreferencesService);
  private readonly log = inject(LogService);
  private readonly router = inject(Router);

  //  schedulerinfo: SchedulerInfo[];

  readonly serverInfo = signal(<ServerInfo>{});
  /** Helper programs; undefined until they are read, null if that failed. */
  readonly services = signal<ServiceStatus[] | null | undefined>(undefined);
  private readonly helpLinks = inject(HelpLinksService);
  readonly default_language = signal('');
  readonly shng_status = signal('');
  status_errorcount = 0;

  readonly valid_languagelist = signal<{ label: string; value: string }[]>([]);

  valid_default_language = '          ';
  readonly selected_language = signal<string | null>(null);
  readonly shng_statuscode = signal(0);

  pwd_clear = '';
  pwd_hash!: string;
  pwd_show!: boolean;
  /** Last secret from createSecret(), empty if none or the backend could not create one. */
  readonly generated_secret = signal('');

  readonly backup_disabled = signal(false);
  readonly restore_disabled = signal(false);
  readonly show_backup_confirm = signal(false);
  /** Host power action waiting for the user's confirmation, null if none. */
  readonly pendingPowerAction = signal<'poweroff' | 'reboot' | null>(null);
  readonly show_restore_chooser = signal(false);
  /** Result of the last pull, shown in a dialog until closed; null if there is none. */
  readonly pullResult = signal<PullResponse | null>(null);
  readonly pullRunning = signal(false);
  /** Per checkout how it stands against its upstream; a checkout is missing if that is not known. */
  readonly pullChecks = signal<Partial<Record<PullRepoName, PullRepoCheck>>>({});
  readonly pullStatusPending = signal(false);
  readonly pullRepoNames: PullRepoName[] = ['core', 'plugins'];
  /** Why the last pull needs a restart of the core to run the updated code; empty if it does not. */
  readonly pullRestartReasons = computed(() => this.pullResult()?.impact?.restart ?? []);
  /** Plugins the last pull updated; a reload is enough for them (never set if a restart is needed). */
  readonly pullReloadPlugins = computed(() => this.pullResult()?.impact?.reload ?? []);
  /** True if the last pull moved a checkout, but neither a restart nor a reload is needed. */
  readonly pullNothingNeeded = computed(
    () =>
      (this.pullResult()?.repos.some((repo) => repo.changed) ?? false) &&
      this.pullRestartReasons().length === 0 &&
      this.pullReloadPlugins().length === 0,
  );

  // -----------------------------------------------------
  //  Vars for the EVAL syntax checker
  //
  readonly evalCodeEditor = viewChild<CodeEditorComponent>('evalcodeeditor');
  readonly evalCodeEditor2 = viewChild<CodeEditorComponent>('evalcodeeditor2');

  myEvalTextarea = '';
  myRelativeTo = '';
  readonly myEvalResult = signal('');
  readonly myResultType = signal('');

  readonly myEvalTextOutput = signal('');

  // -----------------------------------------------------
  //  Vars for the YAML syntax checker
  //
  readonly codeEditor = viewChild<CodeEditorComponent>('codeeditor');
  readonly codeEditor2 = viewChild<CodeEditorComponent>('codeeditor2');

  myTextarea = '';

  readonly myTextOutput = signal('');

  // -----------------------------------------------------
  //  Vars for the YAML converter
  //
  readonly converterCodeEditor = viewChild<CodeEditorComponent>('convertercodeeditor');
  readonly converterCodeEditor2 = viewChild<CodeEditorComponent>('convertercodeeditor2');

  myConverterTextarea = '';

  readonly myConverterTextOutput = signal('');

  private readonly rawCacheInfo = signal<CacheEntryType[]>([]);
  readonly cacheAllChecked = signal(false);

  readonly cacheSortField = signal('');
  readonly cacheSortOrder = signal<1 | -1>(1);

  /** Column-sorted view - pure computed over a copy; the entry objects stay
   *  identity-stable, so checkbox mutations (checked flags) keep working. */
  readonly cacheInfo = computed(() => {
    const list = this.rawCacheInfo();
    const field = this.cacheSortField();
    if (!field) {
      return list;
    }
    const ord = this.cacheSortOrder();
    return [...list].sort((a, b) => {
      const av = String((a as unknown as Record<string, unknown>)[field] ?? '').toLowerCase();
      const bv = String((b as unknown as Record<string, unknown>)[field] ?? '').toLowerCase();
      return av < bv ? -ord : av > bv ? ord : 0;
    });
  });

  sortCache(field: string): void {
    this.cacheSortOrder.set(
      this.cacheSortField() === field ? (this.cacheSortOrder() === 1 ? -1 : 1) : 1,
    );
    this.cacheSortField.set(field);
  }

  public setTitle(newTitle: string) {
    this.titleService.setTitle(newTitle);
  }

  ngOnInit() {
    // this.log.log('ServicesComponent.ngOnInit');

    this.dataServiceServer
      .getServerinfo()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        this.shng_status.set('?');
        this.default_language.set(this.appConfig.defaultLanguage);

        this.serverInfo.set(<ServerInfo>response);

        this.getShngStatus();

        this.valid_languagelist.set([
          { label: 'English', value: 'en' },
          { label: 'Deutsch', value: 'de' },
          { label: 'Français', value: 'fr' },
        ]);

        this.selected_language.set(this.default_language());

        this.setTitle(this.translate.instant('SERVICES.SERVICES'));

        this.loadCacheOrphans();
        this.loadPullStatus();
        this.loadServices();
      });
  }

  loadCacheOrphans() {
    this.dataService
      .getCacheOrphans()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        this.rawCacheInfo.set(Array.isArray(response) ? (response as CacheEntryType[]) : []);
        this.cacheAllChecked.set(false);
      });
  }

  deleteCacheEntry(entryNr: number) {
    // this.log.log('deleteCacheEntry', this.cacheInfo[entryNr].filename);
    this.dataService
      .deleteCacheFile(this.cacheInfo()[entryNr].filename)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.loadCacheOrphans();
      });
  }

  deleteCacheSelected() {
    const filelist: string[] = [];
    for (const entry of this.cacheInfo()) {
      if (entry.checked) {
        filelist.push(entry.filename);
      }
    }

    this.dataService
      .deleteCacheFile(JSON.stringify(filelist))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.loadCacheOrphans();
      });
  }

  cacheCheckAll() {
    for (const entry of this.cacheInfo()) {
      entry.checked = this.cacheAllChecked();
    }
  }

  createPwdHash() {
    this.log.log('createPwdHash');
    this.dataService
      .hashPassword(this.pwd_clear)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((hash) => {
        this.pwd_hash = hash ?? '';
      });
  }

  /** Show a new random secret from the backend, e.g. for a plain-text token in a plugin configuration. */
  createSecret() {
    this.dataService
      .generateSecret()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((secret) => {
        this.generated_secret.set(secret ?? '');
      });
  }

  checkYaml() {
    // this.myTextoutput = this.myTextarea;

    this.dataService
      .CheckYamlText(this.myTextarea)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        this.myTextOutput.set(response as string);
      });
  }

  checkEval() {
    const evalData = { expression: this.myEvalTextarea, relative_to: this.myRelativeTo };
    this.dataService
      .CheckEvalData(evalData)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        const myResponse = response as { expression: string; type: string; result: unknown };
        this.myEvalTextOutput.set(myResponse.expression);
        this.myResultType.set(myResponse.type);
        if (myResponse.type === 'list' || myResponse.type === 'dict') {
          this.myEvalResult.set(JSON.stringify(myResponse.result));
        } else {
          this.myEvalResult.set(String(myResponse.result));
        }
      });
  }

  convertYaml() {
    // this.myTextoutput = this.myTextarea;

    this.dataService
      .ConvertToYamlText(this.myConverterTextarea)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        this.myConverterTextOutput.set(response as string);
      });
  }

  setLanguage() {
    this.log.log('setLanguage', this.selected_language());
    this.appConfig.setDefaultLanguage(this.selected_language()!);
    this.userPrefs.setLanguage(this.selected_language()!); // persist across reloads
    this.shared.setGuiLanguage();
    this.default_language.set(this.appConfig.defaultLanguage);
  }

  // -------------------------------------------------------
  // translate status text of SmartHomeNG
  //
  translate_shngStatus(text: string) {
    //    const translated_text = this.translate.instant('SHNG_STATE.' + text);
    //    if (translated_text.startsWith('SHNG_STATE.')) {
    //      return text;
    //    }
    return this.translate.instant('SHNG_STATE.' + text);
  }

  // -------------------------------------------------------
  // poll the status of SmartHomeNG and schedule next poll
  //
  getShngStatus() {
    // duration in seconds
    const interval1 = 5000; // standard polling: every 5 seconds
    const interval2 = 1000; // polling while (re)starting: every second
    const interval3 = 3000; // polling while in error state (shng not running)
    this.dataServiceServer
      .getShngServerStatus()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        const res = response as { code?: number; text?: string; details?: string };
        if (res.code === undefined) {
          // shng is not running
          this.status_errorcount += 1;
          this.log.log('getShngStatus', 'SmartHomeNG not running');
          this.shng_status.set(this.translate_shngStatus('waiting') + '...');
        } else {
          // this.log.log('getShngStatus', res.code, res.text);
          this.shng_statuscode.set(res.code);
          let status = this.translate_shngStatus(res.text ?? '');
          if (res.details !== undefined) {
            status += ' (' + res.details + ')';
          }
          this.shng_status.set(status);
          this.status_errorcount = 0;
        }
        if (this.status_errorcount < 20) {
          // schedule next status check
          let interval = interval1;
          if (res.code !== 20) {
            // code = 20 -> status running
            if (this.status_errorcount === 0) {
              interval = interval2;
            } else {
              interval = interval3;
            }
          }
          timer(interval)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(() => this.getShngStatus());
        } else {
          this.log.warn('getShngStatus', 'Statuspolling aborted');
          this.shng_status.set(this.translate_shngStatus('not active'));
          this.shng_statuscode.set(-1);
        }
      });
  }

  // -------------------------------------------------------
  // restart SmartHomeNG server application
  //
  restartShng() {
    this.dataServiceServer
      .restartShngServer()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        const res = response as { result?: string };
        this.log.log('restartShng', res.result);
        this.shng_status.set(this.translate_shngStatus('Restart clicked'));
        this.shng_statuscode.set(-1);
      });
  }

  // -------------------------------------------------------
  // stop SmartHomeNG server application (without restarting it)
  //
  stopShng() {
    this.dataServiceServer
      .stopShngServer()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        const res = response as { result?: string };
        this.log.log('stopShng', res.result);
        this.shng_status.set(this.translate_shngStatus('Stopping'));
        this.shng_statuscode.set(-1);
      });
  }

  // -------------------------------------------------------
  // update the core and/or plugins checkout of the server (git pull); the
  // core has to be restarted separately to run the updated code
  //
  pull(target: PullTarget) {
    const request =
      target === 'core'
        ? this.dataServiceServer.pullCore()
        : target === 'plugins'
          ? this.dataServiceServer.pullPlugins()
          : this.dataServiceServer.pullAll();
    this.pullRunning.set(true);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((response) => {
      const res = response as Partial<PullResponse>;
      this.log.log('pull', target, res.result);
      this.pullResult.set(
        res.repos !== undefined
          ? (res as PullResponse)
          : { result: 'error', text: this.translate.instant('SERVICES.PULL_FAILED'), repos: [] },
      );
      this.pullRunning.set(false);
      this.loadPullStatus();
    });
  }

  /** Reads the helper programs; a separate request as the server checks them over the network. */
  private loadServices() {
    this.dataServiceServer
      .getServices()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((services) => this.services.set(services));
  }

  /** User docs of this page; known only after the server info. */
  protected get helpUrl(): string {
    return this.helpLinks.best('services');
  }

  /** Icon of a helper program, a generic one for a program without its own. */
  serviceIcon(id: string): string {
    return 'assets/img/' + (SERVICE_ICONS[id] ?? 'plugin_unknown.svg');
  }

  // -------------------------------------------------------
  // re-read branch and pull availability (they change when a checkout is switched), then the pull status
  //
  refreshPull() {
    this.dataServiceServer
      .getServerinfo()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        this.serverInfo.set(<ServerInfo>response);
        this.loadPullStatus();
      });
  }

  // -------------------------------------------------------
  // how the server's checkouts stand against their upstream (fetches, so it can take a moment)
  //
  loadPullStatus() {
    if (!this.pullAvailable('core') && !this.pullAvailable('plugins')) {
      return;
    }
    this.pullStatusPending.set(true);
    this.dataServiceServer
      .getPullStatus()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        const checks: Partial<Record<PullRepoName, PullRepoCheck>> = {};
        for (const check of (response as Partial<PullStatusResponse>).repos ?? []) {
          checks[check.repo] = check;
        }
        this.pullChecks.set(checks);
        this.pullStatusPending.set(false);
      });
  }

  private pullAvailable(repo: PullRepoName): boolean {
    return repo === 'core' ? this.appConfig.corePullAvailable : this.appConfig.pluginsPullAvailable;
  }

  /** Branch the checkout is on. */
  pullBranch(repo: PullRepoName): string {
    return repo === 'core' ? this.appConfig.coreBranch : this.appConfig.pluginsBranch;
  }

  /** State of a checkout against its upstream; undefined if not (yet) known. */
  pullStateOf(repo: PullRepoName): PullRepoState | undefined {
    return this.pullAvailable(repo) ? this.pullChecks()[repo]?.state : 'no_upstream';
  }

  /**
   * True if the pull button for the target makes sense. Only a known state disables it: a
   * checkout that is up to date, or one that cannot be fast-forwarded. If the state is unknown
   * (fetch failed) the button stays usable. While a pull or a status check runs, all are disabled.
   */
  canPull(target: PullTarget): boolean {
    if (this.pullRunning() || this.pullStatusPending()) {
      return false;
    }
    const repos = target === 'all' ? this.pullRepoNames : [target];
    if (!repos.every((repo) => this.pullAvailable(repo))) {
      return false;
    }
    const states = repos.map((repo) => this.pullStateOf(repo));
    if (states.some((state) => state === 'diverged' || state === 'blocked')) {
      return false;
    }
    return !states.every((state) => state === 'current' || state === 'ahead');
  }

  /** Top-level directories with changes in a pulled checkout (the plugins for the plugins checkout), sorted. */
  updatedAreas(repo: PullRepoResult): string[] {
    const areas = repo.files.filter((file) => file.includes('/')).map((file) => file.split('/')[0]);
    return [...new Set(areas)].sort();
  }

  closePullResult() {
    this.pullResult.set(null);
  }

  /** Closes the pull result and opens the plugin configuration, where the updated plugins are marked. */
  showPluginsToReload() {
    this.closePullResult();
    void this.router.navigate(['/plugins/config']);
  }

  // -------------------------------------------------------
  // power off / reboot the host system (after confirmation)
  //
  askPowerAction(action: 'poweroff' | 'reboot') {
    this.pendingPowerAction.set(action);
  }

  cancelPowerAction() {
    this.pendingPowerAction.set(null);
  }

  confirmPowerAction() {
    const action = this.pendingPowerAction();
    this.pendingPowerAction.set(null);
    if (action === null) {
      return;
    }
    const request =
      action === 'poweroff'
        ? this.dataServiceServer.poweroffHost()
        : this.dataServiceServer.rebootHost();
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((response) => {
      const res = response as { result?: string; text?: string };
      this.log.log('confirmPowerAction', action, res.result);
      if (res.result === 'ok') {
        this.shng_status.set(this.translate_shngStatus('Stopping'));
        this.shng_statuscode.set(-1);
      } else {
        this.messageService.add({
          severity: 'error',
          summary: this.translate.instant('SERVICES.POWER_ACTION_FAILED'),
          detail: res.text ?? '',
        });
      }
    });
  }

  downloadBackup() {
    const todayDate = new Date();
    const dd = String(todayDate.getDate()).padStart(2, '0');
    const mm = String(todayDate.getMonth() + 1).padStart(2, '0'); // January is 0!
    const yyyy = todayDate.getFullYear();
    const today = yyyy + '-' + mm + '-' + dd;

    this.backup_disabled.set(true);
    this.restore_disabled.set(true);

    let filename = '';
    if (this.serverInfo().backup_stem != null) {
      filename = this.serverInfo().backup_stem;
    }
    if (filename !== '') {
      filename += '_';
    }
    filename += 'shng_config_backup_' + today + '.zip';

    this.dataServiceServer
      .downloadConfigBackup()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        const res = response as Blob;
        // saveAs(res, 'shng_config_backup_' + today + '.zip');
        saveAs(res, filename);
        this.show_backup_confirm.set(true);
        this.backup_disabled.set(false);
        this.restore_disabled.set(false);

        this.ngOnInit();
      });
  }

  restoreBackup() {
    this.show_restore_chooser.set(true);
  }

  myUploader(event: { files: File[] }, form: { clear: () => void }) {
    this.log.log('myUploader', event.files);
    this.log.log('myUploader', event.files[0].name);

    let filecontent: string;

    const reader = new FileReader();

    // file reading started
    reader.addEventListener('loadstart', () => {
      this.log.log('File reading started');
    });

    // file reading finished successfully
    reader.addEventListener('load', function () {
      // const text = this.result;
      // contents of the file
      // this.log.log(text);
    });

    // file reading failed
    reader.addEventListener('error', () => {
      this.log.error('Error: Failed to read file');
      this.messageService.add({
        severity: 'error',
        summary: 'File read error',
        detail: 'Failed to read the selected file.',
      });
    });

    // file read progress
    reader.addEventListener('progress', (e) => {
      if (e.lengthComputable === true) {
        const percent_read = Math.floor((e.loaded / e.total) * 100);
        this.log.log(percent_read + '% read');
      }
    });

    reader.onloadend = () => {
      // this.log.warn(reader.result);
      filecontent = reader.result as string;

      this.fileService
        .saveFile('restore', event.files[0].name, filecontent)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => {
          this.ngOnInit();
        });

      form.clear();
      this.show_restore_chooser.set(false);
    };

    // read as text file
    // reader.readAsText(event.files[0]);
    // reader.readAsBinaryString(event.files[0]);
    reader.readAsDataURL(event.files[0]);
  }

  doUpload(form: { clear: () => void }) {
    this.log.log('doUpload');

    /*
    this.fileService.saveFile('restore', event.files[0].name, 'TEST test')
      .subscribe(
        (response2) => {
        }
      );
*/

    form.clear();
    this.show_restore_chooser.set(false);
  }
}
