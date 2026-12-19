import { monitoredItemRecord } from './monitored-item-records';

const record = (data: Record<string, unknown>) =>
  monitoredItemRecord(
    ['a.b', data],
    (key) => key,
    (time) => `formatted ${time}`,
  );

describe('monitoredItemRecord()', () => {
  it('shows value and last change in the list', () => {
    const { name, value, note } = record({ value: 21.5, last_change: '2026-01-02 03:04:05' });
    expect([name, value, note]).toEqual(['a.b', '21.5', 'formatted 2026-01-02 03:04:05']);
  });

  it('shows falsy values, and lists and dicts as JSON', () => {
    expect(record({ value: false }).value).toBe('false');
    expect(record({ value: 0 }).value).toBe('0');
    expect(record({ value: { a: [1] } }).value).toBe('{"a":[1]}');
  });

  it('is empty before the first answer', () => {
    const { value, note } = record({});
    expect([value, note]).toEqual(['', undefined]);
  });
});
