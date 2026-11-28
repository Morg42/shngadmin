import { signal } from '@angular/core';

/** Sort direction: 1 ascending, -1 descending. */
export type SortOrder = 1 | -1;

/** A sortable column of rows of type T; '' means unsorted. */
export type SortField<T> = (keyof T & string) | '';

/**
 * Click-to-sort state of a data table, as signals for OnPush components.
 *
 * `apply()` returns a sorted copy and is meant to run inside a `computed()`
 * that reads the raw list, so the view re-sorts whenever the list, the field
 * or the order changes. Values compare as lower-cased strings; a missing
 * value sorts as the empty string.
 */
export class TableSort<T extends object> {
  readonly field;
  readonly order = signal<SortOrder>(1);

  /** @param initialField column sorted ascending before the first click ('' keeps the input order) */
  constructor(initialField: SortField<T> = '') {
    this.field = signal<SortField<T>>(initialField);
  }

  /** Header click: reverse the order on the current column, sort ascending on another one. */
  toggle(field: keyof T & string): void {
    this.order.set(this.field() === field && this.order() === 1 ? -1 : 1);
    this.field.set(field);
  }

  /** Sorted copy of *list* by the current field and order. */
  apply(list: readonly T[]): T[] {
    const field = this.field();
    if (!field) {
      return [...list];
    }
    const ord = this.order();
    const key = (row: T): string => String(row[field] ?? '').toLowerCase();
    return [...list].sort((a, b) => {
      const av = key(a);
      const bv = key(b);
      return av < bv ? -ord : av > bv ? ord : 0;
    });
  }
}
