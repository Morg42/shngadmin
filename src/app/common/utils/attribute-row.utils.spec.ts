import { attributeRowWithKey, itemConfig } from './attribute-row.utils';
import { InputKind } from './input-type.utils';

describe('attributeRowWithKey', () => {
  const kindOf = (key: string): InputKind => (['cache', 'nw'].includes(key) ? 'toggle' : 'text');

  it('gives an empty row the value false when the attribute is shown as a toggle', () => {
    for (const value of ['', null, undefined]) {
      expect(attributeRowWithKey({ key: '', value }, 'cache', kindOf)).toEqual({
        key: 'cache',
        value: false,
      });
    }
  });

  it('empties the false of a toggle when the name changes to an attribute with another control', () => {
    const row = attributeRowWithKey({ key: '', value: '' }, 'nw', kindOf);
    expect(attributeRowWithKey(row, 'nw_acl', kindOf)).toEqual({ key: 'nw_acl', value: '' });
  });

  it('keeps the value when the name changes from one toggle to another', () => {
    expect(attributeRowWithKey({ key: 'nw', value: true }, 'cache', kindOf).value).toBe(true);
    expect(attributeRowWithKey({ key: 'nw', value: false }, 'cache', kindOf).value).toBe(false);
  });

  it('keeps a value that has been entered', () => {
    expect(attributeRowWithKey({ key: 'eval', value: '1' }, 'eval_x', kindOf).value).toBe('1');
    expect(attributeRowWithKey({ key: 'eval', value: 'yes' }, 'cache', kindOf).value).toBe('yes');
    expect(attributeRowWithKey({ key: 'eval', value: false }, 'eval_x', kindOf).value).toBe(false);
  });
});

describe('itemConfig', () => {
  it('contains the type, the display name and all named rows', () => {
    const rows = [
      { key: ' eval ', value: '1' },
      { key: '', value: 'x' },
    ];
    expect(itemConfig('num', 'Kitchen', rows)).toEqual({ type: 'num', name: 'Kitchen', eval: '1' });
  });

  it('leaves out a blank display name', () => {
    expect(itemConfig('num', '', [])).toEqual({ type: 'num' });
    expect(itemConfig('num', '  ', [])).toEqual({ type: 'num' });
  });
});
