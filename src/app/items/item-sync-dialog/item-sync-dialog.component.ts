import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  model,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { ButtonDirective } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { DialogKeysDirective } from '../../common/directives/dialog-keys.directive';
import {
  ItemSyncAttributeValue,
  ItemSyncError,
  ItemSyncPlan,
  ItemSyncResult,
} from '../../common/models/item-sync';
import { ItemsApiService } from '../../common/services/items-api.service';

/**
 * "Sync new items from disk": shows what a re-read of the item files would add to the running
 * item tree and creates the new items on request. Changed and removed items are only listed;
 * they need a restart. The plan is loaded by open() and again after every outdated or refused
 * apply, so what the user sees is what the backend applies (it checks the plan's digest).
 */
@Component({
  selector: 'app-item-sync-dialog',
  templateUrl: './item-sync-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonDirective, Dialog, DialogKeysDirective, TranslatePipe],
})
export class ItemSyncDialogComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly itemsApi = inject(ItemsApiService);
  private readonly translate = inject(TranslateService);
  private readonly messageService = inject(MessageService);

  readonly visible = model(false);
  /** Emitted after a successful apply (also when some items could not be created). */
  readonly synced = output<ItemSyncResult>();

  /** The plan being shown; null while loading or when it could not be loaded. */
  readonly plan = signal<ItemSyncPlan | null>(null);
  readonly loading = signal(false);
  readonly applying = signal(false);
  /** Outcome of the last apply; replaces the plan view when something needs attention. */
  readonly result = signal<ItemSyncResult | null>(null);
  /** Translated text of the last failed request or outdated plan; '' = none. */
  readonly errorMessage = signal('');
  /** New items whose descendants are unfolded. */
  readonly expanded = signal<ReadonlySet<string>>(new Set());

  readonly hasFileErrors = computed(() => (this.plan()?.errors.length ?? 0) > 0);
  readonly hasNewItems = computed(() => (this.plan()?.new.length ?? 0) > 0);
  /** The files and the running tree agree: nothing new, changed or removed, no errors. */
  readonly nothingToDo = computed(() => {
    const plan = this.plan();
    return (
      plan !== null &&
      !this.hasFileErrors() &&
      plan.new.length === 0 &&
      plan.changed.length === 0 &&
      plan.removed.length === 0
    );
  });
  readonly canApply = computed(
    () =>
      this.result() === null &&
      this.hasNewItems() &&
      !this.hasFileErrors() &&
      !this.loading() &&
      !this.applying(),
  );

  /** Shows the dialog and loads the plan. */
  open() {
    this.result.set(null);
    this.errorMessage.set('');
    this.visible.set(true);
    this.loadPlan();
  }

  /** Reads the plan from the backend; keeps a message set by the caller. */
  loadPlan() {
    this.loading.set(true);
    this.plan.set(null);
    this.expanded.set(new Set());
    this.itemsApi
      .getItemSyncPlan()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (plan) => {
          this.plan.set(plan);
          this.loading.set(false);
        },
        error: (err: ItemSyncError) => {
          this.errorMessage.set(this.failureText(err, 'ITEMS.SYNC_LOAD_FAILED'));
          this.loading.set(false);
        },
      });
  }

  /** Reads the plan again at the user's request. */
  reload() {
    this.result.set(null);
    this.errorMessage.set('');
    this.loadPlan();
  }

  /** Creates the new items of the shown plan. */
  apply() {
    const plan = this.plan();
    if (!plan || !this.canApply()) return;
    this.errorMessage.set('');
    this.applying.set(true);
    this.itemsApi
      .applyItemSync(plan.digest)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => this.onApplied(result),
        error: (err: ItemSyncError) => this.onApplyFailed(err),
      });
  }

  toggleExpanded(path: string) {
    this.expanded.update((current) => {
      const next = new Set(current);
      if (!next.delete(path)) next.add(path);
      return next;
    });
  }

  /** Display text of an attribute value; null = attribute not set. */
  formatValue(value: ItemSyncAttributeValue | null): string {
    if (value === null) return this.translate.instant('ITEMS.SYNC_ATTRIBUTE_NOT_SET');
    return typeof value === 'string' ? value : JSON.stringify(value);
  }

  private onApplied(result: ItemSyncResult) {
    this.applying.set(false);
    this.messageService.add({
      severity: 'success',
      summary: this.translate.instant('ITEMS.SYNC_SUCCESS_TITLE'),
      detail: this.translate.instant('ITEMS.SYNC_SUCCESS_DETAIL', { count: result.created.length }),
      life: 5000,
    });
    this.synced.emit(result);
    if (result.not_created.length === 0 && result.errors.length === 0) {
      this.visible.set(false);
    } else {
      this.result.set(result);
    }
  }

  private onApplyFailed(err: ItemSyncError) {
    this.applying.set(false);
    switch (err.kind) {
      case 'tree_changed':
        this.loadPlan();
        this.errorMessage.set(this.translate.instant('ITEMS.SYNC_TREE_CHANGED'));
        break;
      case 'parse_errors':
        this.loadPlan();
        this.errorMessage.set(this.translate.instant('ITEMS.SYNC_PARSE_ERRORS'));
        break;
      default:
        this.errorMessage.set(this.failureText(err, 'ITEMS.SYNC_FAILED'));
    }
  }

  /** Translated hint for a busy backend, otherwise the backend's message or the fallback. */
  private failureText(err: ItemSyncError, fallbackKey: string): string {
    if (err.kind === 'busy') return this.translate.instant('ITEMS.OPERATION_BUSY');
    return err.message || this.translate.instant(fallbackKey);
  }
}
