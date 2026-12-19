import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { Title } from '@angular/platform-browser';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MessageService, PrimeTemplate, type ToastMessageOptions } from 'primeng/api';
import { ButtonDirective } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Subject } from 'rxjs';
import { map, startWith, switchMap, tap } from 'rxjs/operators';
import { RecordListComponent } from '../../common/components/record-list/record-list.component';
import { DialogKeysDirective } from '../../common/directives/dialog-keys.directive';
import { HeaderActionsDirective } from '../../common/directives/header-actions.directive';
import { CancelOutcome, ThreadInfo, ThreadTaskDetails } from '../../common/models/thread-info';
import { LogService } from '../../common/services/log.service';
import { ThreadsApiService } from '../../common/services/threads-api.service';
import { ViewportService } from '../../common/services/viewport.service';
import { TableSort } from '../../common/utils/table-sort.utils';
import { injectTranslate } from '../../common/utils/translate.utils';
import { formatRuntime, threadRecordGroups, threadRecordId } from './thread-records';

/** A task run selected for cancellation, pending the user's confirmation. */
export interface CancelTarget {
  ident: number;
  taskId: number;
  name: string;
}

/** Toast severity and translation key reporting each cancellation outcome. */
const CANCEL_TOASTS: Record<
  CancelOutcome,
  Pick<ToastMessageOptions, 'severity' | 'sticky'> & { key: string }
> = {
  requested: { severity: 'success', key: 'THREADS.CANCEL_REQUESTED' },
  not_found: { severity: 'info', key: 'THREADS.CANCEL_NOT_FOUND' },
  not_cancellable: { severity: 'warn', key: 'THREADS.CANCEL_NOT_CANCELLABLE' },
  error: { severity: 'error', key: 'THREADS.CANCEL_FAILED', sticky: true },
};

@Component({
  selector: 'app-threads',
  templateUrl: './threads.component.html',
  styleUrls: ['./threads.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    ButtonDirective,
    Dialog,
    DialogKeysDirective,
    HeaderActionsDirective,
    PrimeTemplate,
    RecordListComponent,
  ],
})
export class ThreadsComponent implements OnInit {
  private dataService = inject(ThreadsApiService);
  private translate = inject(TranslateService);
  private titleService = inject(Title);
  private messageService = inject(MessageService);
  private readonly log = inject(LogService);

  private readonly reload$ = new Subject<void>();

  /** Raw [total count, thread list] response as a signal, refetched on reload().
   *  toSignal() subscribes on construction and unsubscribes on destroy - no
   *  DestroyRef or manual markForCheck needed. The API service returns of({})
   *  on error, so normalize anything non-array to an empty result. */
  private readonly threadsResponse = toSignal(
    this.reload$.pipe(
      startWith(undefined),
      switchMap(() => this.dataService.getThreads()),
      tap((response) => this.log.log('getThreads', { response })),
      map((response) =>
        Array.isArray(response)
          ? (response as [number, ThreadInfo[]])
          : ([0, []] as [number, ThreadInfo[]]),
      ),
    ),
    { initialValue: [0, []] as [number, ThreadInfo[]] },
  );

  /** Click-to-sort state of the table. */
  readonly sort = new TableSort<ThreadInfo>();
  readonly sortField = this.sort.field;
  readonly sortOrder = this.sort.order;

  protected readonly formatRuntime = formatRuntime;
  protected readonly phone = inject(ViewportService).phone;

  readonly threads_count = computed(() => this.threadsResponse()[0]);

  /** Sorted view derived from the raw list - sorting is a pure computed over
   *  a copy, never an in-place mutation of shared state. */
  readonly threadsList = computed(() => {
    const list = this.threadsResponse()[1];
    return this.sort.apply(list);
  });

  private readonly translateKey = injectTranslate();
  /** Threads as phones show them. */
  protected readonly recordGroups = computed(() =>
    threadRecordGroups(this.threadsList(), this.threads_count(), this.translateKey()),
  );

  /** Stack dialog state: the thread whose stack was requested and the loaded details (null = task finished). */
  readonly stackVisible = signal(false);
  readonly stackThreadName = signal('');
  private readonly stackDetails = signal<ThreadTaskDetails | null>(null);
  readonly stackTaskFinished = signal(false);
  readonly stackText = computed(() => this.stackDetails()?.stack.join('') ?? '');
  readonly stackCancellable = computed(() => this.stackDetails()?.task.cancellable ?? false);

  /** Task run awaiting the user's confirmation to be cancelled; null while no confirmation is open. */
  readonly cancelTarget = signal<CancelTarget | null>(null);

  sortBy(field: keyof ThreadInfo & string): void {
    this.sort.toggle(field);
  }

  /** Thread of a record in the list on phones. */
  protected threadOf(recordId: string): ThreadInfo | undefined {
    return this.threadsList().find((thread) => threadRecordId(thread) === recordId);
  }

  reload(): void {
    this.reload$.next();
  }

  /** Load the current stack of the task running on ``thread`` and open the stack dialog. */
  showStack(thread: ThreadInfo): void {
    this.stackThreadName.set(thread.name);
    this.dataService.getThreadTask(Number(thread.id)).subscribe((details) => {
      this.stackDetails.set(details);
      this.stackTaskFinished.set(details === null);
      this.stackVisible.set(true);
    });
  }

  /** Open the cancel confirmation for the task running on ``thread``. */
  askCancel(thread: ThreadInfo): void {
    if (thread.task) {
      this.cancelTarget.set({
        ident: Number(thread.id),
        taskId: thread.task.task_id,
        name: thread.name,
      });
    }
  }

  /** Open the cancel confirmation for the task shown in the stack dialog. */
  askCancelFromStack(): void {
    const details = this.stackDetails();
    if (details) {
      this.cancelTarget.set({
        ident: details.id,
        taskId: details.task.task_id,
        name: details.task.name,
      });
    }
  }

  abortCancel(): void {
    this.cancelTarget.set(null);
  }

  /** Request cancellation of the confirmed task run, report the outcome and reload the list. */
  confirmCancel(): void {
    const target = this.cancelTarget();
    if (!target) {
      return;
    }
    this.cancelTarget.set(null);
    this.dataService.cancelThreadTask(target.ident, target.taskId).subscribe((outcome) => {
      const { key, ...toast } = CANCEL_TOASTS[outcome];
      this.messageService.add({
        ...toast,
        summary: this.translate.instant(key),
        detail: target.name,
        life: 5000,
      });
      this.stackVisible.set(false);
      this.reload();
    });
  }

  ngOnInit() {
    this.titleService.setTitle(this.translate.instant('MENU.THREADS'));
  }
}
