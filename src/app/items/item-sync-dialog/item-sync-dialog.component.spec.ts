import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Observable, of, throwError } from 'rxjs';
import { translateTestingModule } from '../../../testing/test-helpers';
import { ItemSyncError, ItemSyncPlan, ItemSyncResult } from '../../common/models/item-sync';
import { ItemsApiService } from '../../common/services/items-api.service';
import { ItemSyncDialogComponent } from './item-sync-dialog.component';

const emptyPlan: ItemSyncPlan = { digest: 'd0', errors: [], new: [], changed: [], removed: [] };

const newOnlyPlan: ItemSyncPlan = {
  ...emptyPlan,
  digest: 'd1',
  new: [
    { path: 'a.b', attributes: [], descendants: ['a.b.c', 'a.b.d'] },
    { path: 'z', attributes: [], descendants: [] },
  ],
};

const fullPlan: ItemSyncPlan = {
  ...newOnlyPlan,
  digest: 'd2',
  changed: [
    {
      path: 'x',
      attributes: [
        { name: 'cycle', old: '5', new: '7' },
        { name: 'eval_trigger', old: null, new: ['a', 'b'] },
      ],
      descendants: [],
    },
  ],
  removed: [{ path: 'y', attributes: [], descendants: ['y.z'] }],
};

const errorPlan: ItemSyncPlan = {
  ...newOnlyPlan,
  digest: 'd3',
  errors: [{ filename: 'broken.yaml', message: 'bad yaml', path: null }],
};

const cleanResult: ItemSyncResult = { created: ['a.b', 'a.b.c', 'z'], not_created: [], errors: [] };

describe('ItemSyncDialogComponent', () => {
  let component: ItemSyncDialogComponent;
  let fixture: ComponentFixture<ItemSyncDialogComponent>;
  let mockItemsApi: { getItemSyncPlan: jest.Mock; applyItemSync: jest.Mock };
  let messageService: MessageService;

  function setPlans(...plans: Observable<ItemSyncPlan>[]) {
    plans.forEach((plan) => mockItemsApi.getItemSyncPlan.mockReturnValueOnce(plan));
  }

  /** The dialog renders into document.body, not into the fixture element. */
  function overlayText(): string {
    fixture.detectChanges();
    return document.body.textContent ?? '';
  }

  beforeEach(async () => {
    mockItemsApi = {
      getItemSyncPlan: jest.fn().mockReturnValue(of(emptyPlan)),
      applyItemSync: jest.fn().mockReturnValue(of(cleanResult)),
    };

    await TestBed.configureTestingModule({
      imports: [ItemSyncDialogComponent, translateTestingModule],
      providers: [{ provide: ItemsApiService, useValue: mockItemsApi }, MessageService],
    }).compileComponents();

    fixture = TestBed.createComponent(ItemSyncDialogComponent);
    component = fixture.componentInstance;
    messageService = TestBed.inject(MessageService);
  });

  afterEach(() => {
    fixture.destroy();
    document.body.innerHTML = '';
  });

  // ---------------------------------------------------------------------
  // open() / loading
  // ---------------------------------------------------------------------

  it('open() shows the dialog and loads the plan', () => {
    setPlans(of(newOnlyPlan));
    component.open();
    expect(component.visible()).toBe(true);
    expect(mockItemsApi.getItemSyncPlan).toHaveBeenCalledTimes(1);
    expect(component.plan()).toEqual(newOnlyPlan);
    expect(component.loading()).toBe(false);
  });

  it('is loading while the plan is pending, apply is disabled', () => {
    mockItemsApi.getItemSyncPlan.mockReturnValueOnce(new Observable<ItemSyncPlan>());
    component.open();
    expect(component.loading()).toBe(true);
    expect(component.plan()).toBeNull();
    expect(component.canApply()).toBe(false);
  });

  it('shows the failure and offers no apply when the plan cannot be loaded', () => {
    setPlans(throwError(() => new ItemSyncError('other', 'backend down')));
    component.open();
    expect(component.loading()).toBe(false);
    expect(component.plan()).toBeNull();
    expect(component.errorMessage()).toBe('backend down');
    expect(component.canApply()).toBe(false);
  });

  it('reload() reads the plan again and clears an earlier result', () => {
    setPlans(of(newOnlyPlan), of(emptyPlan));
    component.open();
    component.result.set(cleanResult);
    component.reload();
    expect(mockItemsApi.getItemSyncPlan).toHaveBeenCalledTimes(2);
    expect(component.result()).toBeNull();
    expect(component.plan()).toEqual(emptyPlan);
  });

  // ---------------------------------------------------------------------
  // plan states
  // ---------------------------------------------------------------------

  it('file errors: lists them and disables apply even with new items', () => {
    setPlans(of(errorPlan));
    component.open();
    expect(component.hasFileErrors()).toBe(true);
    expect(component.canApply()).toBe(false);
    const text = overlayText();
    expect(text).toContain('broken.yaml');
    expect(text).toContain('bad yaml');
    const apply = document.getElementById('btn-item-sync-apply') as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
  });

  it('new items only: apply enabled, descendants hidden until a root is expanded', () => {
    setPlans(of(newOnlyPlan));
    component.open();
    expect(component.canApply()).toBe(true);
    expect(overlayText()).toContain('a.b');
    expect(overlayText()).not.toContain('a.b.c');

    component.toggleExpanded('a.b');
    expect(overlayText()).toContain('a.b.c');
    expect(overlayText()).toContain('a.b.d');

    component.toggleExpanded('a.b');
    expect(overlayText()).not.toContain('a.b.c');
  });

  it('changed and removed: shown as info with attribute deltas, apply stays enabled for the new items', () => {
    setPlans(of(fullPlan));
    component.open();
    const text = overlayText();
    expect(text).toContain('x');
    expect(text).toContain('cycle');
    expect(text).toContain('5');
    expect(text).toContain('7');
    expect(text).toContain('["a","b"]');
    expect(text).toContain('y');
    expect(text).toContain('ITEMS.SYNC_REQUIRES_RESTART');
    expect(component.canApply()).toBe(true);
  });

  it('changed/removed only: no new items, apply disabled', () => {
    setPlans(of({ ...fullPlan, new: [] }));
    component.open();
    expect(component.nothingToDo()).toBe(false);
    expect(component.canApply()).toBe(false);
    expect(overlayText()).toContain('ITEMS.SYNC_NO_NEW');
  });

  it('nothing to do: message shown, apply disabled', () => {
    setPlans(of(emptyPlan));
    component.open();
    expect(component.nothingToDo()).toBe(true);
    expect(component.canApply()).toBe(false);
    expect(overlayText()).toContain('ITEMS.SYNC_NOTHING_TO_DO');
  });

  it('formatValue() renders strings, lists as JSON and an absent value as the translated placeholder', () => {
    expect(component.formatValue('5')).toBe('5');
    expect(component.formatValue(['a', 'b'])).toBe('["a","b"]');
    expect(component.formatValue(null)).toBe('ITEMS.SYNC_ATTRIBUTE_NOT_SET');
  });

  // ---------------------------------------------------------------------
  // apply()
  // ---------------------------------------------------------------------

  it('apply() sends the digest of the shown plan', () => {
    setPlans(of(newOnlyPlan));
    component.open();
    component.apply();
    expect(mockItemsApi.applyItemSync).toHaveBeenCalledWith('d1');
  });

  it('apply() does nothing while file errors are shown', () => {
    setPlans(of(errorPlan));
    component.open();
    component.apply();
    expect(mockItemsApi.applyItemSync).not.toHaveBeenCalled();
  });

  it('a clean success emits synced, toasts and closes the dialog', () => {
    setPlans(of(newOnlyPlan));
    const syncedEvents: ItemSyncResult[] = [];
    component.synced.subscribe((r) => syncedEvents.push(r));
    const toast = jest.spyOn(messageService, 'add');
    component.open();
    component.apply();
    expect(syncedEvents).toEqual([cleanResult]);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
    expect(component.visible()).toBe(false);
    expect(component.applying()).toBe(false);
  });

  it('a partial success emits synced and keeps the dialog open showing not_created and errors', () => {
    const partial: ItemSyncResult = {
      created: ['a.b', 'z'],
      not_created: ['a.b.d', 'q'],
      errors: [{ path: 'q', message: 'invalid type' }],
    };
    mockItemsApi.applyItemSync.mockReturnValueOnce(of(partial));
    setPlans(of(newOnlyPlan));
    const syncedEvents: ItemSyncResult[] = [];
    component.synced.subscribe((r) => syncedEvents.push(r));
    component.open();
    component.apply();
    expect(syncedEvents).toEqual([partial]);
    expect(component.visible()).toBe(true);
    expect(component.result()).toEqual(partial);
    expect(component.canApply()).toBe(false);
    const text = overlayText();
    expect(text).toContain('a.b.d');
    expect(text).toContain('invalid type');
  });

  it('409 tree_changed: shows the message and reloads the plan, nothing emitted', () => {
    mockItemsApi.applyItemSync.mockReturnValueOnce(
      throwError(() => new ItemSyncError('tree_changed', 'files changed')),
    );
    setPlans(of(newOnlyPlan), of(fullPlan));
    const syncedEvents: ItemSyncResult[] = [];
    component.synced.subscribe((r) => syncedEvents.push(r));
    component.open();
    component.apply();
    expect(mockItemsApi.getItemSyncPlan).toHaveBeenCalledTimes(2);
    expect(component.plan()).toEqual(fullPlan);
    expect(component.errorMessage()).toBe('ITEMS.SYNC_TREE_CHANGED');
    expect(syncedEvents).toEqual([]);
    expect(component.visible()).toBe(true);
    expect(component.applying()).toBe(false);
  });

  it('409 busy: shows the busy message, keeps the plan and allows a retry', () => {
    mockItemsApi.applyItemSync.mockReturnValueOnce(
      throwError(() => new ItemSyncError('busy', 'still running')),
    );
    setPlans(of(newOnlyPlan));
    component.open();
    component.apply();
    expect(component.errorMessage()).toBe('ITEMS.OPERATION_BUSY');
    expect(component.plan()).toEqual(newOnlyPlan);
    expect(mockItemsApi.getItemSyncPlan).toHaveBeenCalledTimes(1);
    expect(component.canApply()).toBe(true);
  });

  it('422 parse_errors: reloads the plan, which then shows the errors', () => {
    mockItemsApi.applyItemSync.mockReturnValueOnce(
      throwError(() => new ItemSyncError('parse_errors', 'errors')),
    );
    setPlans(of(newOnlyPlan), of(errorPlan));
    component.open();
    component.apply();
    expect(component.plan()).toEqual(errorPlan);
    expect(component.errorMessage()).toBe('ITEMS.SYNC_PARSE_ERRORS');
    expect(component.canApply()).toBe(false);
  });

  it('other failure: shows the backend message and keeps the plan', () => {
    mockItemsApi.applyItemSync.mockReturnValueOnce(
      throwError(() => new ItemSyncError('other', 'digest missing')),
    );
    setPlans(of(newOnlyPlan));
    component.open();
    component.apply();
    expect(component.errorMessage()).toBe('digest missing');
    expect(component.plan()).toEqual(newOnlyPlan);
  });
});
