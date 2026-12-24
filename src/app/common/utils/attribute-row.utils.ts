import { InputKind } from './input-type.utils';
import { AttributeRow } from './input-validation.utils';

/** Returns `row` with the name `key` and a value that matches what the input
 *  control of that attribute shows.
 *
 *  A toggle shows an empty value as off, so it becomes `false`; the `false` of
 *  a toggle becomes empty again if the new attribute has another control. The
 *  name changes with every typed character, so a row may pass through several
 *  attributes. Any other value is kept.
 *
 *  @param kindOf control used for an attribute name, see
 *    AttributeCatalogService.attributeInputKind() */
export function attributeRowWithKey(
  row: AttributeRow,
  key: string,
  kindOf: (key: string) => InputKind,
): AttributeRow {
  const isToggle = kindOf(key) === 'toggle';
  const isEmpty = row.value === '' || row.value === null || row.value === undefined;
  if (isToggle && isEmpty) {
    return { key, value: false };
  }
  if (!isToggle && row.value === false && kindOf(row.key) === 'toggle') {
    return { key, value: '' };
  }
  return { key, value: row.value };
}

/** Returns the complete attribute set of an item as entered in a dialog.
 *
 *  @param type data type of the item
 *  @param displayName the attribute `name`, left out if it is blank
 *  @param rows the other attributes; rows without a name are skipped */
export function itemConfig(
  type: string,
  displayName: string,
  rows: AttributeRow[],
): Record<string, unknown> {
  const config: Record<string, unknown> = { type };
  if (displayName.trim() !== '') {
    config['name'] = displayName;
  }
  for (const row of rows) {
    const key = row.key.trim();
    if (key !== '') {
      config[key] = row.value;
    }
  }
  return config;
}
