import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ItemsApiService } from '../../common/services/items-api.service';
import { AttributeValueInputComponent } from './attribute-value-input.component';

describe('AttributeValueInputComponent', () => {
  let component: AttributeValueInputComponent;
  let fixture: ComponentFixture<AttributeValueInputComponent>;
  let mockItemsApi: { getItemList: jest.Mock };

  beforeEach(async () => {
    mockItemsApi = {
      getItemList: jest.fn().mockReturnValue(of(['home.light', 'home.sensor'])),
    };

    await TestBed.configureTestingModule({
      imports: [AttributeValueInputComponent],
      providers: [{ provide: ItemsApiService, useValue: mockItemsApi }],
    }).compileComponents();

    fixture = TestBed.createComponent(AttributeValueInputComponent);
    component = fixture.componentInstance;
  });

  // ---------------------------------------------------------------------
  // inputKind — control selection
  // ---------------------------------------------------------------------

  it('picks "select" when a valid_list is given, regardless of type', () => {
    fixture.componentRef.setInput('type', 'str');
    fixture.componentRef.setInput('validList', ['a', 'b']);
    expect(component.inputKind).toBe('select');
  });

  it('picks "toggle" for bool', () => {
    fixture.componentRef.setInput('type', 'bool');
    expect(component.inputKind).toBe('toggle');
  });

  it('picks "list" for list and list(subtype) alike', () => {
    fixture.componentRef.setInput('type', 'list');
    expect(component.inputKind).toBe('list');
    fixture.componentRef.setInput('type', 'list(num)');
    expect(component.inputKind).toBe('list');
  });

  it('picks "dict" for dict', () => {
    fixture.componentRef.setInput('type', 'dict');
    expect(component.inputKind).toBe('dict');
  });

  it('picks "password" for password', () => {
    fixture.componentRef.setInput('type', 'password');
    expect(component.inputKind).toBe('password');
  });

  it('picks "number" for int/scene', () => {
    for (const t of ['int', 'scene']) {
      fixture.componentRef.setInput('type', t);
      expect(component.inputKind).toBe('number');
    }
  });

  it('picks "decimal" for float/num', () => {
    for (const t of ['float', 'num']) {
      fixture.componentRef.setInput('type', t);
      expect(component.inputKind).toBe('decimal');
    }
  });

  it('emits a decimal value typed into a num attribute, point or comma', () => {
    const emitted: unknown[] = [];
    component.valueChange.subscribe((v) => emitted.push(v));
    fixture.componentRef.setInput('type', 'num');
    fixture.detectChanges();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input');
    for (const text of ['0.5', '0,25']) {
      input.value = text;
      input.dispatchEvent(new Event('input'));
    }
    expect(emitted).toEqual([0.5, 0.25]);
  });

  it('picks "autocomplete" for str', () => {
    fixture.componentRef.setInput('type', 'str');
    expect(component.inputKind).toBe('autocomplete');
  });

  it('falls back to "text" for unmapped types (foo, ip, mac, knx_ga, ...)', () => {
    for (const t of ['foo', 'ip', 'ipv4', 'ipv6', 'mac', 'knx_ga']) {
      fixture.componentRef.setInput('type', t);
      expect(component.inputKind).toBe('text');
    }
  });

  // ---------------------------------------------------------------------
  // selectOptions
  // ---------------------------------------------------------------------

  it('maps validList to label/value pairs', () => {
    fixture.componentRef.setInput('type', 'str');
    fixture.componentRef.setInput('validList', ['rw', 'ro']);
    expect(component.selectOptions).toEqual([
      { label: 'rw', value: 'rw' },
      { label: 'ro', value: 'ro' },
    ]);
  });

  it('synthesizes true/false options for a bool with no validList', () => {
    fixture.componentRef.setInput('type', 'bool');
    expect(component.selectOptions).toEqual([
      { label: 'true', value: true },
      { label: 'false', value: false },
    ]);
  });

  // ---------------------------------------------------------------------
  // list editor
  // ---------------------------------------------------------------------

  it('seeds listRows from an existing array value', () => {
    fixture.componentRef.setInput('value', ['a', 'b']);
    expect(component.listRows()).toEqual(['a', 'b']);
  });

  it('parses a legacy JSON-array string into listRows', () => {
    fixture.componentRef.setInput('value', '["a", "b"]');
    expect(component.listRows()).toEqual(['a', 'b']);
  });

  it('treats a non-JSON legacy string as a single row, not dropped', () => {
    fixture.componentRef.setInput('value', 'not json');
    expect(component.listRows()).toEqual(['not json']);
  });

  it('addListRow()/removeListRow()/updateListRow() mutate and emit the array', () => {
    fixture.componentRef.setInput('value', ['a']);
    let emitted: unknown;
    component.valueChange.subscribe((v) => (emitted = v));

    component.addListRow();
    expect(component.listRows()).toEqual(['a', '']);
    expect(emitted).toEqual(['a', '']);

    component.updateListRow(1, 'b');
    expect(emitted).toEqual(['a', 'b']);

    component.removeListRow(0);
    expect(component.listRows()).toEqual(['b']);
    expect(emitted).toEqual(['b']);
  });

  it('shows a non-scalar list entry as JSON and emits it back as the original structure', () => {
    fixture.componentRef.setInput('value', [
      'matter.switch',
      { a: 1 },
      ['x'],
      'matter.link_quality',
    ]);
    expect(component.listRows()).toEqual([
      'matter.switch',
      '{"a":1}',
      '["x"]',
      'matter.link_quality',
    ]);

    let emitted: unknown;
    component.valueChange.subscribe((v) => (emitted = v));
    component.updateListRow(0, 'matter.other');
    expect(emitted).toEqual(['matter.other', { a: 1 }, ['x'], 'matter.link_quality']);
  });

  it('never emits the string "[object Object]" for a list entry', () => {
    fixture.componentRef.setInput('value', [{ a: 1 }]);
    let emitted: unknown;
    component.valueChange.subscribe((v) => (emitted = v));
    component.addListRow();
    expect(JSON.stringify(emitted)).not.toContain('object Object');
  });

  it('keeps number/bool/null list entries typed when another row is edited', () => {
    fixture.componentRef.setInput('value', ['a', 5, 1.5, true, false, null]);
    let emitted: unknown;
    component.valueChange.subscribe((v) => (emitted = v));
    component.updateListRow(0, 'b');
    expect(emitted).toEqual(['b', 5, 1.5, true, false, null]);
  });

  it('coerces text typed into a list(num)/list(int)/list(bool) row to the subtype', () => {
    fixture.componentRef.setInput('type', 'list(num)');
    fixture.componentRef.setInput('value', []);
    let emitted: unknown;
    component.valueChange.subscribe((v) => (emitted = v));
    component.addListRow();
    component.updateListRow(0, '2.5');
    expect(emitted).toEqual([2.5]);
    component.updateListRow(0, 'abc');
    expect(emitted).toEqual(['abc']);
  });

  it('leaves text in a plain list as a string', () => {
    fixture.componentRef.setInput('type', 'list');
    fixture.componentRef.setInput('value', []);
    let emitted: unknown;
    component.valueChange.subscribe((v) => (emitted = v));
    component.addListRow();
    component.updateListRow(0, '5');
    expect(emitted).toEqual(['5']);
  });

  // ---------------------------------------------------------------------
  // dict editor
  // ---------------------------------------------------------------------

  it('seeds dictRows from an existing object value', () => {
    fixture.componentRef.setInput('value', { a: 1, b: 'x' });
    expect(component.dictRows()).toEqual([
      { key: 'a', value: '1' },
      { key: 'b', value: 'x' },
    ]);
  });

  it('shows a non-scalar dict value as JSON and emits it back as the original structure', () => {
    fixture.componentRef.setInput('value', { a: { b: 1 }, c: 'x' });
    expect(component.dictRows()).toEqual([
      { key: 'a', value: '{"b":1}' },
      { key: 'c', value: 'x' },
    ]);

    let emitted: unknown;
    component.valueChange.subscribe((v) => (emitted = v));
    component.updateDictRowValue(1, 'y');
    expect(emitted).toEqual({ a: { b: 1 }, c: 'y' });
  });

  it('keeps number/bool/null dict values typed when another row is edited', () => {
    fixture.componentRef.setInput('value', { a: 1, b: true, c: null, d: 'x' });
    let emitted: unknown;
    component.valueChange.subscribe((v) => (emitted = v));
    component.updateDictRowValue(3, 'y');
    expect(emitted).toEqual({ a: 1, b: true, c: null, d: 'y' });
  });

  it('parses a legacy JSON-object string into dictRows', () => {
    fixture.componentRef.setInput('value', '{"a": "1"}');
    expect(component.dictRows()).toEqual([{ key: 'a', value: '1' }]);
  });

  it('addDictRow()/updateDictRowKey()/updateDictRowValue()/removeDictRow() mutate and emit an object, skipping empty keys', () => {
    fixture.componentRef.setInput('value', {});
    let emitted: unknown;
    component.valueChange.subscribe((v) => (emitted = v));

    component.addDictRow();
    component.updateDictRowKey(0, 'k');
    component.updateDictRowValue(0, 'v');
    expect(emitted).toEqual({ k: 'v' });

    component.addDictRow(); // second row left with an empty key
    expect(emitted).toEqual({ k: 'v' }); // empty-key row excluded from the emitted object

    component.removeDictRow(0);
    expect(emitted).toEqual({});
  });

  // ---------------------------------------------------------------------
  // item-path autocomplete
  // ---------------------------------------------------------------------

  it('searchItemPaths() lazily loads the item list once, then filters locally', () => {
    component.searchItemPaths({ query: 'light' });
    expect(mockItemsApi.getItemList).toHaveBeenCalledTimes(1);
    expect(component.filteredItemPaths()).toEqual(['home.light']);

    component.searchItemPaths({ query: 'sensor' });
    expect(mockItemsApi.getItemList).toHaveBeenCalledTimes(1); // not called again
    expect(component.filteredItemPaths()).toEqual(['home.sensor']);
  });
});
