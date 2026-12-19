import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MessageService, TreeNode } from 'primeng/api';
import { Tree } from 'primeng/tree';
import { of, Subject } from 'rxjs';
import {
  createMockAppConfigService,
  createMockAttributeCatalogService,
  createMockAuthService,
  createMockStreamService,
  translateTestingModule,
} from '../../../testing/test-helpers';
import { ItemDetails } from '../../common/models/item-details';
import { ItemSyncResult } from '../../common/models/item-sync';
import { AppConfigService } from '../../common/services/app-config.service';
import { AttributeCatalogService } from '../../common/services/attribute-catalog.service';
import { AuthService } from '../../common/services/auth.service';
import { ItemsApiService } from '../../common/services/items-api.service';
import { PluginsApiService } from '../../common/services/plugins-api.service';
import { ServerApiService } from '../../common/services/server-api.service';
import { SharedService } from '../../common/services/shared.service';
import { StreamService } from '../../common/services/stream.service';
import { ItemSyncDialogComponent } from '../item-sync-dialog/item-sync-dialog.component';
import { ItemTreeComponent } from './item-tree.component';

describe('ItemTreeComponent', () => {
  let component: ItemTreeComponent;
  let fixture: ComponentFixture<ItemTreeComponent>;
  let mockStream: ReturnType<typeof createMockStreamService>;

  beforeEach(async () => {
    const mockServerApi = {
      getServerBasicinfo: () => of({}),
      getServerinfo: () => of({}),
      shng_serverinfo: {},
    };

    mockStream = createMockStreamService();

    const mockItemsApi = {
      getItemList: jest.fn().mockReturnValue(of([])),
      getItemTree: jest.fn().mockReturnValue(of([0, []])),
      getItemDetails: jest.fn().mockReturnValue(of([{}])),
      changeItemValue: jest.fn().mockReturnValue(of({})),
      createItem: jest.fn().mockReturnValue(of({})),
      editItem: jest.fn().mockReturnValue(of({ result: 'ok' })),
      renameItem: jest
        .fn()
        .mockReturnValue(
          of({ result: 'ok', new_path: 'new', rewritten_references: [], failed_references: [] }),
        ),
      deleteItem: jest.fn().mockReturnValue(of({})),
      getItemReferences: jest.fn().mockReturnValue(of([])),
      removeReferences: jest.fn().mockReturnValue(of({ removed: [], skipped_ambiguous: [] })),
    };

    const mockPluginsApi = {};

    await TestBed.configureTestingModule({
      imports: [ItemTreeComponent, translateTestingModule],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ServerApiService, useValue: mockServerApi },
        { provide: AuthService, useValue: createMockAuthService() },
        { provide: AppConfigService, useValue: createMockAppConfigService() },
        { provide: ItemsApiService, useValue: mockItemsApi },
        { provide: PluginsApiService, useValue: mockPluginsApi },
        { provide: AttributeCatalogService, useValue: createMockAttributeCatalogService() },
        { provide: StreamService, useValue: mockStream },
        MessageService,
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(ItemTreeComponent, {
        set: {
          imports: [TranslatePipe, Tree],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(ItemTreeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('monitored items', () => {
    let shared: SharedService;

    const setMonitored = (...paths: string[]) => {
      shared.monitoredItemsList.set(paths.map((path) => [path, {}]));
      fixture.detectChanges();
    };

    beforeEach(() => {
      shared = TestBed.inject(SharedService);
      setMonitored('a', 'b');
    });

    afterEach(() => shared.monitoredItemsList.set([]));

    it('are subscribed on the stream', () => {
      expect([...mockStream.subscribed]).toEqual(['a', 'b']);
    });

    it('show what the stream sends', () => {
      mockStream.emitItem('b', { value: 5, last_change_by: 'Knx:None', last_update_by: 'a:b' });

      expect(shared.monitoredItemsList()).toEqual([
        ['a', {}],
        ['b', expect.objectContaining({ value: 5, last_change_by: 'Knx', last_update_by: 'a:b' })],
      ]);
    });

    it('are subscribed when monitoring is switched on', () => {
      component.monitorItem('c', true);
      fixture.detectChanges();

      expect([...mockStream.subscribed]).toEqual(['a', 'b', 'c']);
    });

    it('are released when monitoring is switched off', () => {
      component.monitorItem('a', false);
      fixture.detectChanges();

      expect([...mockStream.subscribed]).toEqual(['b']);
    });

    it('keep their subscription when another item or a value changes', () => {
      const watchItem = jest.spyOn(mockStream, 'watchItem');

      mockStream.emitItem('a', { value: 1 });
      component.monitorItem('b', false);
      fixture.detectChanges();

      expect(watchItem).not.toHaveBeenCalled();
      expect([...mockStream.subscribed]).toEqual(['a']);
    });

    it('are released, but stay in the list, when the page is left', () => {
      fixture.destroy();

      expect(mockStream.subscribed.size).toBe(0);
      expect(shared.monitoredItemsList().map(([path]) => path)).toEqual(['a', 'b']);
    });

    describe('when the page opens', () => {
      let answers: Record<string, Subject<Partial<ItemDetails>[]>>;
      let getItemDetails: jest.Mock;

      const openPage = () => TestBed.createComponent(ItemTreeComponent).detectChanges();

      beforeEach(() => {
        answers = { a: new Subject(), b: new Subject() };
        getItemDetails = jest.fn((path: string) => answers[path]);
        TestBed.inject(ItemsApiService).getItemDetails = getItemDetails;
      });

      it('get their first value from the item details if the stream sends nothing', () => {
        openPage();

        answers['b'].next([{ value: 'x &lt; y', last_change: 'then', changed_by: 'Knx' }]);

        expect(shared.monitoredItemsList()).toEqual([
          ['a', {}],
          [
            'b',
            expect.objectContaining({
              value: 'x < y',
              last_change: 'then',
              last_change_by: 'Knx',
            }),
          ],
        ]);
      });

      it('keep the value of the stream when the item details arrive later', () => {
        openPage();
        mockStream.emitItem('a', { value: 'new' });

        answers['a'].next([{ value: 'old' }]);

        expect(shared.monitoredItemsList()[0][1]['value']).toBe('new');
      });

      it('stay empty if the item details cannot be read', () => {
        openPage();

        answers['a'].next([]);

        expect(shared.monitoredItemsList()[0]).toEqual(['a', {}]);
      });

      it('are not requested again if they already have data', () => {
        mockStream.emitItem('a', { value: 1 });

        openPage();

        expect(getItemDetails.mock.calls).toEqual([['b']]);
      });
    });
  });

  describe('sort mode', () => {
    /** Server response in load order: top level b/a, below a: x10/X2/x1. */
    const loadOrderTree = () => [
      { label: 'b', path: 'b', children: [] },
      {
        label: 'a',
        path: 'a',
        children: [
          { label: 'x10', path: 'a.x10', children: [] },
          { label: 'X2', path: 'a.X2', children: [] },
          { label: 'x1', path: 'a.x1', children: [] },
        ],
      },
    ];
    const labels = (nodes: TreeNode[] | undefined) => (nodes ?? []).map((n) => n.label);
    const tree = () => component.filteredTree() as TreeNode[];

    beforeEach(() => {
      localStorage.clear();
      TestBed.inject(ItemsApiService).getItemTree = jest
        .fn()
        .mockImplementation(() => of([5, loadOrderTree()]));
    });

    afterEach(() => localStorage.clear());

    it('shows the load order by default', () => {
      component.getItemtree();

      expect(component.treeSortMode()).toBe('load');
      expect(labels(tree())).toEqual(['b', 'a']);
    });

    it('sorts every level alphabetically after switching, keeping expanded nodes', () => {
      component.getItemtree();
      const a = tree()[1];
      a.expanded = true;

      component.setTreeSortMode('alphabetical');

      expect(labels(tree())).toEqual(['a', 'b']);
      expect(labels(tree()[0].children)).toEqual(['x1', 'X2', 'x10']);
      expect(tree()[0]).toBe(a);
      expect(a.expanded).toBe(true);
    });

    it('restores the load order when switched back', () => {
      component.getItemtree();
      component.setTreeSortMode('alphabetical');

      component.setTreeSortMode('load');

      expect(labels(tree())).toEqual(['b', 'a']);
      expect(labels(tree()[1].children)).toEqual(['x10', 'X2', 'x1']);
    });

    it('remembers the mode and applies it to the next tree load', () => {
      component.setTreeSortMode('alphabetical');

      const next = TestBed.createComponent(ItemTreeComponent);
      next.detectChanges();
      next.componentInstance.getItemtree();

      expect(next.componentInstance.treeSortMode()).toBe('alphabetical');
      expect(labels(next.componentInstance.filteredTree() as TreeNode[])).toEqual(['a', 'b']);
    });

    it('keeps the alphabetical order in a filtered tree', () => {
      component.getItemtree();
      component.setTreeSortMode('alphabetical');

      component.filterNodes('x');

      expect(labels(tree())).toEqual(['a']);
      expect(labels(tree()[0].children)).toEqual(['x1', 'X2', 'x10']);
    });
  });

  it('getItemtree(selectPath) re-selects the node at that path in the rebuilt tree', () => {
    const tree = {
      label: 'root',
      children: [
        {
          label: 'a',
          path: 'a',
          children: [{ label: 'b', path: 'a.b', children: [] }],
        },
      ],
    };
    TestBed.inject(ItemsApiService).getItemTree = jest.fn().mockReturnValue(of([1, [tree]]));

    component.getItemtree('a.b');

    expect(component.selectedFile).toBeTruthy();
    expect((component.selectedFile as unknown as { path: string }).path).toBe('a.b');
    expect(TestBed.inject(ItemsApiService).getItemDetails).toHaveBeenCalledWith('a.b');
  });

  it('getItemtree(selectPath) is a no-op selection-wise when the path is not found', () => {
    component.selectedFile = undefined as never;
    component.getItemtree('does.not.exist');
    expect(component.selectedFile).toBeUndefined();
  });

  // Regression tests for the "more actions" popup menu eating clicks: when
  // itemActionsMenuItems was a plain getter, it returned a brand-new array
  // of brand-new object literals on every read, so PrimeNG's untracked
  // *ngFor tore down and rebuilt the popup's <li>s on every unrelated
  // change-detection tick while it was open - dropping a click that landed
  // mid-rebuild. Built once into a signal instead, the reference must stay
  // stable across CD cycles UNLESS something it actually depends on
  // changes (a real language switch) - two reads with nothing in between
  // would pass trivially for any signal regardless of correctness, so
  // these drive an unrelated signal write (mimicking the websocket-pushed
  // monitored-item update that originally triggered the bug) and a real
  // translate.use() language switch between reads instead.
  it('itemActionsMenuItems stays referentially stable across an unrelated signal write and CD cycle', () => {
    TestBed.inject(TranslateService).use('de');
    fixture.detectChanges();
    const first = component.itemActionsMenuItems();

    component.itemcount.set(component.itemcount() + 1);
    fixture.detectChanges();

    expect(component.itemActionsMenuItems()).toBe(first);
  });

  it('itemActionsMenuItems rebuilds with a new reference when the language actually changes', () => {
    const translate = TestBed.inject(TranslateService);
    translate.use('de');
    fixture.detectChanges();
    const first = component.itemActionsMenuItems();

    translate.use('en');
    fixture.detectChanges();

    expect(component.itemActionsMenuItems()).not.toBe(first);
  });
});

describe('ItemTreeComponent sync shortcut', () => {
  let fixture: ComponentFixture<ItemTreeComponent>;
  let mockItemsApi: Record<string, jest.Mock>;

  beforeEach(async () => {
    mockItemsApi = {
      getItemList: jest.fn().mockReturnValue(of([])),
      getItemTree: jest.fn().mockReturnValue(of([0, []])),
      getItemDetails: jest.fn().mockReturnValue(of([{}])),
      getItemSyncPlan: jest
        .fn()
        .mockReturnValue(of({ digest: 'd', errors: [], new: [], changed: [], removed: [] })),
    };

    await TestBed.configureTestingModule({
      imports: [ItemTreeComponent, translateTestingModule],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ServerApiService, useValue: { getServerBasicinfo: () => of({}) } },
        { provide: AuthService, useValue: createMockAuthService() },
        { provide: AppConfigService, useValue: createMockAppConfigService() },
        { provide: ItemsApiService, useValue: mockItemsApi },
        { provide: PluginsApiService, useValue: {} },
        { provide: AttributeCatalogService, useValue: createMockAttributeCatalogService() },
        { provide: StreamService, useValue: createMockStreamService() },
        MessageService,
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(ItemTreeComponent, {
        set: {
          imports: [TranslatePipe, Tree, ItemSyncDialogComponent],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(ItemTreeComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    document.body.innerHTML = '';
  });

  function syncDialog(): ItemSyncDialogComponent {
    return fixture.debugElement.query(By.directive(ItemSyncDialogComponent)).componentInstance;
  }

  it('the toolbar button opens the sync dialog, which loads its plan', () => {
    const button = fixture.nativeElement.querySelector('#btn-sync-items') as HTMLButtonElement;
    button.click();
    expect(syncDialog().visible()).toBe(true);
    expect(mockItemsApi['getItemSyncPlan']).toHaveBeenCalledTimes(1);
  });

  it('reloads the item tree when the dialog reports a sync', () => {
    mockItemsApi['getItemTree'].mockClear();
    const result: ItemSyncResult = { created: ['a'], not_created: [], errors: [] };
    syncDialog().synced.emit(result);
    expect(mockItemsApi['getItemTree']).toHaveBeenCalledTimes(1);
  });
});
