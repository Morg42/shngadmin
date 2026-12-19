import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  effect,
  input,
  output,
  signal,
  TemplateRef,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { RecordField, RecordGroup } from '../../models/record-list';
import { ListDetailLayoutComponent } from '../list-detail-layout/list-detail-layout.component';

/**
 * Phone replacement for a table: every record is one line with name, state and
 * one value; a tap opens a page with all of its fields.
 *
 * Content: an optional `<ng-template #recordActions let-id>` with the controls
 * for the record of that id, shown at the top of its page. `#recordContent`
 * replaces the list of fields, such as by a form, and `#recordHeader` adds
 * buttons to the header row of the page.
 */
@Component({
  selector: 'app-record-list',
  templateUrl: './record-list.component.html',
  styleUrl: './record-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ListDetailLayoutComponent, NgTemplateOutlet, RouterLink, TranslatePipe],
})
export class RecordListComponent {
  readonly groups = input.required<readonly RecordGroup[]>();
  /** True while the content of the open page has unsaved input. */
  readonly unsaved = input(false);
  /** Emits the id of a record when its page opens. */
  readonly opened = output<string>();

  protected readonly actions = contentChild<TemplateRef<{ $implicit: string }>>('recordActions');
  protected readonly content = contentChild<TemplateRef<{ $implicit: string }>>('recordContent');
  protected readonly header = contentChild<TemplateRef<{ $implicit: string }>>('recordHeader');
  protected readonly empty = computed(() => this.groups().every((g) => g.records.length === 0));
  protected readonly detailOpen = signal(false);
  /** True while the page of a record is shown. */
  readonly pageOpen = this.detailOpen.asReadonly();
  private readonly selectedId = signal<string | undefined>(undefined);
  /** Looked up by id, so that open details follow new data. */
  protected readonly selected = computed(() =>
    this.groups()
      .flatMap((group) => group.records)
      .find((record) => record.id === this.selectedId()),
  );

  constructor() {
    effect(() => {
      if (!this.selected()) this.detailOpen.set(false);
    });
  }

  /** Opens the page of a record as a tap does. */
  open(id: string): void {
    this.opened.emit(id);
    this.show(id);
  }

  /** Shows the page of a record without reporting it as opened by the user. */
  show(id: string): void {
    this.selectedId.set(id);
    this.detailOpen.set(true);
  }

  /** Types the context of the field template. */
  protected asFields(fields: readonly RecordField[]): readonly RecordField[] {
    return fields;
  }
}
