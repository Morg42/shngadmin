import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslateDirective, TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Textarea } from 'primeng/textarea';
import { ToggleSwitch } from 'primeng/toggleswitch';
import { DialogKeysDirective } from '../../../common/directives/dialog-keys.directive';
import { ItemDetails } from '../../../common/models/item-details';
import { ItemsApiService } from '../../../common/services/items-api.service';
import { LogService } from '../../../common/services/log.service';
import { SharedService } from '../../../common/services/shared.service';
import { itemOperationErrorMessage } from '../item-operation-error.utils';

/**
 * Attributes, value and configuration of one item, with the editor for its
 * value. A value the backend refuses is reported in this component's own
 * dialog. Loading the details is up to the parent.
 */
@Component({
  selector: 'app-item-detail',
  templateUrl: './item-detail.component.html',
  styleUrl: './item-detail.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ButtonDirective,
    Dialog,
    DialogKeysDirective,
    FormsModule,
    RouterLink,
    Textarea,
    ToggleSwitch,
    TranslateDirective,
    TranslatePipe,
  ],
})
export class ItemDetailComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly itemsApi = inject(ItemsApiService);
  private readonly translate = inject(TranslateService);
  private readonly log = inject(LogService);
  readonly shared = inject(SharedService);

  /** The item to show; an object without a path if there is none. */
  readonly details = input.required<ItemDetails>();
  /** False shows the hint to choose an item instead of the details. */
  readonly loaded = input(false);

  readonly updateAge = computed(() => this.shared.ageToString(this.details().update_age ?? 0));
  readonly changeAge = computed(() => this.shared.ageToString(this.details().change_age ?? 0));
  readonly previousUpdateAge = computed(() =>
    this.shared.ageToString(this.details().previous_update_age ?? 0),
  );
  readonly previousChangeAge = computed(() =>
    this.shared.ageToString(this.details().previous_change_age ?? 0),
  );

  /** The input a refused value was entered in; closeAlert() resets it. */
  enteredValue!: { value: unknown };
  alertText = '';
  showItemAlert = false;

  Object = Object;
  JSON = JSON;

  /** Backend returns the source filename without extension (since shng dyn-item); display it
   *  consistently with how filenames are shown elsewhere in the app (e.g. item-configuration). */
  get definedInFilename(): string {
    const filename = this.details().filename;
    return filename && !filename.endsWith('.yaml') ? filename + '.yaml' : filename;
  }

  closeAlert(item_oldvalue: unknown) {
    this.enteredValue.value = item_oldvalue;
    this.showItemAlert = false;
  }

  updateValue(
    item_path: string,
    item_value: boolean | string | { value: string | number | null },
    item_type: string,
    item_oldvalue: unknown,
  ) {
    this.log.log('ItemDetailComponent.updateValue:');
    this.log.log({ item_path }, { item_value });

    if (typeof item_value === 'boolean') {
      const strValue = item_value.toString();
      this.log.log('--> updateValue (bool): ' + strValue);
      this.sendValue(item_path, strValue, { value: strValue });
      return;
    }

    if (typeof item_value === 'string') {
      this.log.log('--> updateValue (string): ' + item_value);
      this.sendValue(item_path, item_value, { value: item_value });
      return;
    }

    if (item_type === 'num' || item_type === 'scene') {
      const numVal = Number(item_value.value);
      if (isNaN(numVal)) {
        this.enteredValue = item_value;
        this.alertText = this.translate.instant('ITEMS.ALERT.NOT NUMERIC');
        this.showItemAlert = true;
        return;
      }
      if (item_type === 'scene' && (numVal < 0 || numVal > 63)) {
        this.enteredValue = item_value;
        this.alertText = this.translate.instant('ITEMS.ALERT.INVALID SCENE NUMBER');
        this.showItemAlert = true;
        return;
      }
    }
    this.log.log('--> updateValue: ' + item_value.value);
    this.sendValue(item_path, item_value.value ?? '', item_value);
  }

  /** Send *value* to the item. If the backend refuses it (e.g. 422: wrong
   *  type, item fading), the alert shows its message with *entered*, whose
   *  value closeAlert() resets to the item's current value. */
  private sendValue(item_path: string, value: string | number, entered: { value: unknown }) {
    this.itemsApi
      .changeItemValue(item_path, value)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: (err: HttpErrorResponse) => {
          this.enteredValue = entered;
          this.alertText = itemOperationErrorMessage(
            err,
            this.translate,
            'ITEMS.ALERT.VALUE REJECTED',
          );
          this.showItemAlert = true;
        },
      });
  }
}
