import { NgOptimizedImage, UpperCasePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import {
  faExclamationTriangle,
  faLaptopCode,
  faPauseCircle,
  faPlayCircle,
} from '@fortawesome/free-solid-svg-icons';
import { TranslateDirective, TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { Bind } from 'primeng/bind';
import { ButtonDirective } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { ProgressSpinner } from 'primeng/progressspinner';
import { Subject, merge, of } from 'rxjs';
import { finalize, map, switchMap, tap } from 'rxjs/operators';
import { RecordListComponent } from '../../common/components/record-list/record-list.component';
import { DialogKeysDirective } from '../../common/directives/dialog-keys.directive';
import { PlugininfoType } from '../../common/models/plugin-info';
import { RecordGroup } from '../../common/models/record-list';
import { LogService } from '../../common/services/log.service';
import { PluginsApiService } from '../../common/services/plugins-api.service';
import { ViewportService } from '../../common/services/viewport.service';
import { TableSort } from '../../common/utils/table-sort.utils';
import { injectTranslate } from '../../common/utils/translate.utils';
import { pluginRecord } from './plugin-records';

/** Load/unload/reload lifecycle actions live on the /plugins/config page - this page only ever drives start/stop. */
type PluginRunStateAction = 'start' | 'stop';

@Component({
  selector: 'app-plugins',
  templateUrl: './plugins.component.html',
  styleUrls: ['./plugins.component.css'],
  providers: [],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FaIconComponent,
    NgOptimizedImage,
    Bind,
    ButtonDirective,
    Dialog,
    DialogKeysDirective,
    InputText,
    ProgressSpinner,
    RecordListComponent,
    TranslateDirective,
    UpperCasePipe,
    TranslatePipe,
  ],
})
export class PluginsComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private pluginsDataService = inject(PluginsApiService);
  private translate = inject(TranslateService);
  private readonly messageService = inject(MessageService);
  private titleService = inject(Title);
  private readonly log = inject(LogService);

  faPlayCircle = faPlayCircle;
  faPauseCircle = faPauseCircle;
  faExclamationTriangle = faExclamationTriangle; // signal deprecated plugin
  faCode = faLaptopCode; // signal plugin in state "develop"

  /** Emits to re-fetch the plugin list (after start/stop actions). */
  private readonly refresh$ = new Subject<void>();

  readonly loading = signal(true);

  readonly spinner_display = signal(false);
  readonly spinner_header = signal('');

  /** Plugin list as the server sends it; refetched on every refresh$ emission. */
  private readonly rawPlugininfo = toSignal(
    merge(of(undefined), this.refresh$).pipe(
      tap(() => this.loading.set(true)),
      switchMap(() => this.pluginsDataService.getPluginsInfo()),
      map((response) => (Array.isArray(response) ? (response as PlugininfoType[]) : [])),
      tap(() => this.loading.set(false)),
    ),
    { initialValue: [] as PlugininfoType[] },
  );

  /** Click-to-sort state of the table. */
  readonly sort = new TableSort<PlugininfoType>('configname');
  readonly sortField = this.sort.field;
  readonly sortOrder = this.sort.order;

  /** Column-sorted view - pure computed over a copy. */
  readonly plugininfo = computed(() => {
    const list = this.rawPlugininfo();
    return this.sort.apply(list);
  });

  sortBy(field: keyof PlugininfoType & string): void {
    this.sort.toggle(field);
  }

  readonly filterText = signal('');

  onFilterChange(value: string): void {
    this.filterText.set(value);
  }

  clearFilter(): void {
    this.filterText.set('');
  }

  readonly filteredPlugins = computed<PlugininfoType[]>(() => {
    const f = this.filterText().toLowerCase();
    if (!f) return this.plugininfo();
    return this.plugininfo().filter(
      (p) =>
        p.configname.toLowerCase().includes(f) ||
        p.pluginname.toLowerCase().includes(f) ||
        p.instancename.toLowerCase().includes(f),
    );
  });

  protected readonly phone = inject(ViewportService).phone;
  private readonly translateKey = injectTranslate();
  /** Plugins as phones show them. */
  protected readonly recordGroups = computed<RecordGroup[]>(() => [
    { records: this.filteredPlugins().map((p) => pluginRecord(p, this.translateKey())) },
  ]);

  protected pluginOf(configname: string): PlugininfoType | undefined {
    return this.plugininfo().find((plugin) => plugin.configname === configname);
  }

  showPluginDetails = false;
  selectedPlugin: PlugininfoType | null = null;

  ngOnInit() {
    this.log.log('PluginsComponent.ngOnInit');
    this.titleService.setTitle(this.translate.instant('MENU.PLUGINS_LIST'));
  }

  private getPlugins() {
    this.refresh$.next();
  }

  parameterLines(parameters: number) {
    let result = Math.round(parameters / 2);
    if (result < 3) {
      result = 3;
    }
    return result;
  }

  attributeLines(parameters: number) {
    let result = Math.round(parameters / 3);
    if (result < 2) {
      result = 2;
    }
    return result;
  }

  goToLink(url: string) {
    window.open(url, '_blank');
  }

  private _runStateAction(pluginConfigName: string, action: PluginRunStateAction): void {
    const spinnerKey: Record<PluginRunStateAction, string> = {
      start: 'PLUGIN.STARTING',
      stop: 'PLUGIN.STOPPING',
    };
    const successKey: Record<PluginRunStateAction, string> = {
      start: 'PLUGIN.STARTED',
      stop: 'PLUGIN.STOPPED_OK',
    };
    const errorKey: Record<PluginRunStateAction, string> = {
      start: 'PLUGIN.START_FAILED',
      stop: 'PLUGIN.STOP_FAILED',
    };

    this.spinner_display.set(true);
    this.spinner_header.set(this.translate.instant(spinnerKey[action]));

    this.pluginsDataService
      .setPluginState(pluginConfigName, action)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.spinner_display.set(false);
        }),
      )
      .subscribe((result) => {
        this.getPlugins();
        if (result === true) {
          this.messageService.add({
            severity: 'success',
            summary: this.translate.instant(successKey[action]),
            detail: pluginConfigName,
            life: 3000,
          });
        } else {
          this.messageService.add({
            severity: 'error',
            summary: this.translate.instant(errorKey[action]),
            detail: pluginConfigName,
            sticky: true,
          });
        }
      });
  }

  stopPlugin(pluginConfigName: string) {
    this._runStateAction(pluginConfigName, 'stop');
  }

  startPlugin(pluginConfigName: string) {
    this._runStateAction(pluginConfigName, 'start');
  }
}
