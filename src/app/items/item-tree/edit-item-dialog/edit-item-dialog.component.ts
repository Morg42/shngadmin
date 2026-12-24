import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
  untracked,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { AutoComplete } from 'primeng/autocomplete';
import { ButtonDirective } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { Subscription } from 'rxjs';
import { DialogKeysDirective } from '../../../common/directives/dialog-keys.directive';
import { ItemDetails } from '../../../common/models/item-details';
import { AttributeCatalogService } from '../../../common/services/attribute-catalog.service';
import { ItemsApiService } from '../../../common/services/items-api.service';
import { SharedService } from '../../../common/services/shared.service';
import { attributeRowWithKey, itemConfig } from '../../../common/utils/attribute-row.utils';
import {
  AttributeRow,
  formatValidationError,
  StringTypeValidators,
  validateAttributeRows,
} from '../../../common/utils/input-validation.utils';
import { AttributeBrowserComponent } from '../../attribute-browser/attribute-browser.component';
import { AttributeValueInputComponent } from '../../attribute-value-input/attribute-value-input.component';
import { itemOperationErrorMessage } from '../item-operation-error.utils';

/** Edits the attributes of an existing item. open() loads the item's editable
 *  config and shows the dialog with it; the input (editItemType,
 *  editItemDisplayName, editItemAttributes) starts from that config on every open(). */
@Component({
  selector: 'app-edit-item-dialog',
  templateUrl: './edit-item-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AttributeBrowserComponent,
    AttributeValueInputComponent,
    AutoComplete,
    ButtonDirective,
    Dialog,
    DialogKeysDirective,
    FormsModule,
    InputText,
    Select,
    TranslatePipe,
  ],
})
export class EditItemDialogComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly itemsApi = inject(ItemsApiService);
  private readonly shared = inject(SharedService);
  private readonly translate = inject(TranslateService);
  private readonly messageService = inject(MessageService);
  readonly attributeCatalogService = inject(AttributeCatalogService);

  private readonly attributeInputKind = (key: string) =>
    this.attributeCatalogService.attributeInputKind(key);

  private readonly editAttrNameInputs = viewChildren('editAttrNameInput', { read: ElementRef });

  readonly itemDetails = input<ItemDetails | undefined>(undefined);
  readonly visible = model(false);
  readonly saved = output<string>();

  /** Complete current attribute set (core + generic) of the item, safe to PATCH
   *  back. itemDetails().config holds the generic attributes only. */
  private readonly editableConfig = signal<Record<string, unknown>>({});
  private configRequest: Subscription | undefined;

  /** Makes every open() start from editableConfig again; showing the dialog by `visible` keeps the input. */
  private readonly openCount = signal(0);

  filteredAttributeNames: string[] = [];

  /** The parent triggers this via a ViewChild call (from the "⋮" menu's
   *  command callback, not a template event) rather than just writing to
   *  the bound editItem_display signal directly - PrimeNG's popup Menu
   *  invokes command() in a context where a plain parent-side signal write
   *  didn't reliably propagate down into this component's visible input on
   *  the first click (needed two clicks to actually open). Setting visible
   *  from inside this component itself, like CreateItemDialogComponent's
   *  open() (B4) and AttributeBrowserComponent's open() (B3), sidesteps
   *  that entirely. */
  open() {
    const path = this.itemDetails()?.path;
    if (!path) return;
    this.configRequest?.unsubscribe();
    this.configRequest = this.itemsApi
      .getEditableConfig(path)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (config) => {
          if (this.itemDetails()?.path !== path) return;
          this.editableConfig.set(config);
          this.openCount.update((count) => count + 1);
          this.visible.set(true);
        },
        error: (err: HttpErrorResponse) => {
          this.messageService.add({
            severity: 'error',
            summary: itemOperationErrorMessage(err, this.translate, 'ITEMS.EDIT_LOAD_FAILED'),
            detail: path,
            life: 5000,
          });
        },
      });
  }

  readonly editItemType = linkedSignal<string>(() => {
    this.openCount();
    return (this.editableConfig()['type'] as string) ?? this.itemDetails()?.type ?? 'str';
  });

  /** The attribute `name`. */
  readonly editItemDisplayName = linkedSignal<string>(() => {
    this.openCount();
    return String(this.editableConfig()['name'] ?? '');
  });

  readonly editItemAttributes = linkedSignal<AttributeRow[]>(() => {
    this.openCount();
    const rows = Object.entries(this.editableConfig())
      .filter(([key]) => !AttributeCatalogService.ATTRIBUTES_WITH_DEDICATED_FIELDS.includes(key))
      .map(([key, value]) => ({ key, value }));
    // untracked: a reload of the catalog must not discard the user's input
    return untracked(() =>
      rows.map((row) => attributeRowWithKey(row, row.key, this.attributeInputKind)),
    );
  });

  readonly editItemError = linkedSignal<string>(() => {
    this.openCount();
    return '';
  });

  /** The user's input, compared on back to notice unsaved changes. */
  readonly formValue = () => [
    this.editItemType(),
    this.editItemDisplayName(),
    this.editItemAttributes(),
  ];

  addEditAttributeRow() {
    this.editItemAttributes.update((rows) => [...rows, { key: '', value: '' }]);
    setTimeout(() =>
      this.editAttrNameInputs()?.at(-1)!?.nativeElement.querySelector('input')?.focus(),
    );
  }

  /** Renames the row in place, see attributeRowWithKey(). */
  setAttributeKey(row: AttributeRow, key: string) {
    Object.assign(row, attributeRowWithKey(row, key, this.attributeInputKind));
  }

  removeEditAttributeRow(index: number) {
    this.editItemAttributes.update((rows) => rows.filter((_, i) => i !== index));
  }

  /** currentRow is the row being typed into - excluded from the "already
   *  used elsewhere" check, otherwise its own live-typed value (e.g. typing
   *  "cache" updates attr.key to "cache" as you type) would hide the exact
   *  match from its own suggestions, showing only longer/different names. */
  searchAttributeNames(event: { query: string }, currentRow?: { key: string; value: unknown }) {
    const q = event.query.toLowerCase();
    const used = this.editItemAttributes()
      .filter((a) => a !== currentRow)
      .map((a) => a.key);
    this.filteredAttributeNames = Object.keys(
      this.attributeCatalogService.attributeCatalog(),
    ).filter(
      (a) =>
        a.toLowerCase().includes(q) &&
        !used.includes(a) &&
        !AttributeCatalogService.ATTRIBUTES_WITH_DEDICATED_FIELDS.includes(a),
    );
  }

  private readonly attributeValidators: StringTypeValidators = {
    isKnxGroupaddress: (v) => this.shared.is_knx_groupaddress(v),
    isMac: (v) => this.shared.is_mac(v),
    isIpv4: (v) => this.shared.is_ipv4(v),
    isIpv6: (v) => this.shared.is_ipv6(v),
    isHostname: (v) => this.shared.is_hostname(v),
  };

  submitEditItem() {
    const path = this.itemDetails()?.path;
    if (!path) return;

    const invalid = validateAttributeRows(
      this.editItemAttributes(),
      (key) => ({
        type: this.attributeCatalogService.attributeType(key),
        valid_min: this.attributeCatalogService.attributeValidMin(key),
        valid_max: this.attributeCatalogService.attributeValidMax(key),
      }),
      this.attributeValidators,
    );
    if (invalid) {
      this.editItemError.set(
        `'${invalid.key}': ${formatValidationError(invalid.error, (k) => this.translate.instant(k))}`,
      );
      return;
    }

    const config = itemConfig(
      this.editItemType(),
      this.editItemDisplayName(),
      this.editItemAttributes(),
    );

    this.editItemError.set('');
    this.itemsApi
      .editItem(path, config)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.visible.set(false);
          this.messageService.add({
            severity: 'success',
            summary: this.translate.instant('ITEMS.EDIT_SUCCESS_TITLE'),
            detail: path,
            life: 5000,
          });
          this.saved.emit(path);
        },
        error: (err: HttpErrorResponse) => {
          this.editItemError.set(
            itemOperationErrorMessage(err, this.translate, 'ITEMS.EDIT_FAILED'),
          );
        },
      });
  }
}
