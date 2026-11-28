import { TableSort } from './table-sort.utils';

interface Row {
  name: string;
  group?: string;
}

const rows: Row[] = [
  { name: 'beta' },
  { name: 'Alpha', group: 'x' },
  { name: 'gamma', group: 'a' },
];

const names = (list: Row[]): string[] => list.map((r) => r.name);

describe('TableSort', () => {
  it('keeps the input order while no field is set', () => {
    expect(names(new TableSort<Row>().apply(rows))).toEqual(['beta', 'Alpha', 'gamma']);
  });

  it('sorts ascending and case-insensitively by its initial field', () => {
    expect(names(new TableSort<Row>('name').apply(rows))).toEqual(['Alpha', 'beta', 'gamma']);
  });

  it('does not reorder the input list', () => {
    new TableSort<Row>('name').apply(rows);
    expect(names(rows)).toEqual(['beta', 'Alpha', 'gamma']);
  });

  it('toggle() on the current field reverses the order', () => {
    const sort = new TableSort<Row>('name');
    sort.toggle('name');
    expect(sort.order()).toBe(-1);
    expect(names(sort.apply(rows))).toEqual(['gamma', 'beta', 'Alpha']);
  });

  it('toggle() on another field sorts ascending by it, missing values first', () => {
    const sort = new TableSort<Row>('name');
    sort.toggle('name');
    sort.toggle('group');
    expect(sort.field()).toBe('group');
    expect(sort.order()).toBe(1);
    expect(names(sort.apply(rows))).toEqual(['beta', 'gamma', 'Alpha']);
  });
});
