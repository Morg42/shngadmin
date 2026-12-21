import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import {
  createMockAttributeCatalogService,
  translateTestingModule,
} from '../../../../testing/test-helpers';
import { ItemDetails } from '../../../common/models/item-details';
import { AttributeCatalogService } from '../../../common/services/attribute-catalog.service';
import { ItemsApiService } from '../../../common/services/items-api.service';
import { EditItemDialogComponent } from './edit-item-dialog.component';

describe('EditItemDialogComponent', () => {
  let component: EditItemDialogComponent;
  let fixture: ComponentFixture<EditItemDialogComponent>;
  let mockItemsApi: { editItem: jest.Mock; getEditableConfig: jest.Mock };

  /** Shows the dialog for an item with the given details and editable config. */
  function openWith(details: Partial<ItemDetails>, config: Record<string, unknown>) {
    fixture.componentRef.setInput('itemDetails', details as ItemDetails);
    mockItemsApi.getEditableConfig.mockReturnValue(of(config));
    component.open();
  }

  beforeEach(async () => {
    mockItemsApi = {
      editItem: jest.fn().mockReturnValue(of({})),
      getEditableConfig: jest.fn().mockReturnValue(of({})),
    };

    await TestBed.configureTestingModule({
      imports: [EditItemDialogComponent, translateTestingModule],
      providers: [
        { provide: ItemsApiService, useValue: mockItemsApi },
        {
          provide: AttributeCatalogService,
          useValue: createMockAttributeCatalogService({
            type: { type: 'str', valid_list: ['bool', 'num', 'str'], source: 'core' },
            cache: { type: 'bool', source: 'core' },
          }),
        },
        MessageService,
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(EditItemDialogComponent);
    component = fixture.componentInstance;
  });

  it('open() loads the editable config of the shown item, then shows the dialog', () => {
    const response = new Subject<Record<string, unknown>>();
    fixture.componentRef.setInput('itemDetails', { path: 'a', type: 'num' } as ItemDetails);
    mockItemsApi.getEditableConfig.mockReturnValue(response);

    component.open();
    expect(mockItemsApi.getEditableConfig).toHaveBeenCalledWith('a');
    expect(component.visible()).toBe(false);

    response.next({ type: 'num' });
    expect(component.visible()).toBe(true);
  });

  it('open() reports a failed load and keeps the dialog closed', () => {
    const messages = jest.spyOn(TestBed.inject(MessageService), 'add');
    fixture.componentRef.setInput('itemDetails', { path: 'a', type: 'num' } as ItemDetails);
    mockItemsApi.getEditableConfig.mockReturnValue(throwError(() => ({ error: {} })));

    component.open();

    expect(component.visible()).toBe(false);
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', summary: 'ITEMS.EDIT_LOAD_FAILED' }),
    );
  });

  it('open() ignores a config arriving after another item has been shown', () => {
    const response = new Subject<Record<string, unknown>>();
    fixture.componentRef.setInput('itemDetails', { path: 'a', type: 'num' } as ItemDetails);
    mockItemsApi.getEditableConfig.mockReturnValue(response);
    component.open();

    fixture.componentRef.setInput('itemDetails', { path: 'b', type: 'num' } as ItemDetails);
    response.next({ type: 'num' });

    expect(component.visible()).toBe(false);
  });

  // ---------------------------------------------------------------------
  // Seeding from the editable config
  // ---------------------------------------------------------------------

  it('editItemType/editItemAttributes seed from the editable config, excluding type', () => {
    openWith({ path: 'a', type: 'num' }, { type: 'num', eval: '1', cycle: '30' });

    expect(component.editItemType()).toBe('num');
    expect(component.editItemAttributes()).toEqual([
      { key: 'eval', value: '1' },
      { key: 'cycle', value: '30' },
    ]);
  });

  it('editItemType falls back to itemDetails.type when the config names none', () => {
    openWith({ path: 'a', type: 'bool' }, {});

    expect(component.editItemType()).toBe('bool');
    expect(component.editItemAttributes()).toEqual([]);
  });

  it('open() after closing starts from the loaded config, discarding any unsaved edit', () => {
    openWith({ path: 'a', type: 'num' }, { eval: '1' });
    component.editItemAttributes.set([{ key: 'eval', value: 'unsaved-edit' }]);

    component.visible.set(false);
    component.open();

    expect(component.editItemAttributes()).toEqual([{ key: 'eval', value: '1' }]);
  });

  // ---------------------------------------------------------------------
  // Attribute rows
  // ---------------------------------------------------------------------

  it('addEditAttributeRow()/removeEditAttributeRow() mutate editItemAttributes', () => {
    fixture.componentRef.setInput('itemDetails', { path: 'a', type: 'num' } as ItemDetails);

    component.addEditAttributeRow();
    expect(component.editItemAttributes()).toEqual([{ key: '', value: '' }]);

    component.removeEditAttributeRow(0);
    expect(component.editItemAttributes()).toEqual([]);
  });

  it('searchAttributeNames excludes name/type (dedicated fields) and keys already used in another row', () => {
    fixture.componentRef.setInput('itemDetails', { path: 'a', type: 'num' } as ItemDetails);
    const usedRow = { key: 'cache', value: '' };
    const typingRow = { key: '', value: '' };
    component.editItemAttributes.set([usedRow, typingRow]);

    component.searchAttributeNames({ query: '' }, typingRow);

    expect(component.filteredAttributeNames).not.toContain('type');
    expect(component.filteredAttributeNames).not.toContain('cache');
  });

  // ---------------------------------------------------------------------
  // submitEditItem()
  // ---------------------------------------------------------------------

  it('submitEditItem() calls editItem() with the assembled config, closes the dialog and emits saved', () => {
    fixture.componentRef.setInput('itemDetails', {
      path: 'a',
      type: 'num',
    } as ItemDetails);
    component.visible.set(true);
    component.editItemType.set('str');
    component.editItemAttributes.set([{ key: 'eval', value: '1' }]);
    const savedSpy = jest.fn();
    component.saved.subscribe(savedSpy);

    component.submitEditItem();

    expect(mockItemsApi.editItem).toHaveBeenCalledWith('a', { type: 'str', eval: '1' });
    expect(component.visible()).toBe(false);
    expect(savedSpy).toHaveBeenCalledWith('a');
  });

  it('submitEditItem() shows the busy message when another item operation is still running', () => {
    fixture.componentRef.setInput('itemDetails', { path: 'a', type: 'num' } as ItemDetails);
    mockItemsApi.editItem.mockReturnValue(
      throwError(() => ({
        status: 409,
        error: {
          error: "Item operation 'rename_item(a.b)' is still running - retry when it has finished",
        },
      })),
    );
    component.visible.set(true);

    component.submitEditItem();

    expect(component.editItemError()).toBe('ITEMS.OPERATION_BUSY');
  });

  it('submitEditItem() surfaces an error, keeps the dialog open and does not emit saved', () => {
    fixture.componentRef.setInput('itemDetails', { path: 'a', type: 'num' } as ItemDetails);
    mockItemsApi.editItem.mockReturnValue(
      throwError(() => ({ error: { error: 'name collision' } })),
    );
    component.visible.set(true);
    const savedSpy = jest.fn();
    component.saved.subscribe(savedSpy);

    component.submitEditItem();

    expect(component.editItemError()).toBe('name collision');
    expect(component.visible()).toBe(true);
    expect(savedSpy).not.toHaveBeenCalled();
  });

  it('submitEditItem() is a no-op without a path', () => {
    fixture.componentRef.setInput('itemDetails', undefined);

    component.submitEditItem();

    expect(mockItemsApi.editItem).not.toHaveBeenCalled();
  });

  it('submitEditItem() rejects an out-of-range attribute value without calling the API', () => {
    fixture.componentRef.setInput('itemDetails', {
      path: 'a',
      type: 'num',
    } as ItemDetails);
    component.visible.set(true);
    component.editItemAttributes.set([{ key: 'database_maxage', value: -5 }]);

    const attrCatalog = TestBed.inject(AttributeCatalogService) as unknown as {
      attributeType: jest.Mock;
      attributeValidMin: jest.Mock;
    };
    attrCatalog.attributeType.mockReturnValue('num');
    attrCatalog.attributeValidMin.mockReturnValue(0);

    component.submitEditItem();

    expect(mockItemsApi.editItem).not.toHaveBeenCalled();
    expect(component.editItemError()).toContain('database_maxage');
  });
});
