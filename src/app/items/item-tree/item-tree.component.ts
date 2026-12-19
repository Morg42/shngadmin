import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  OnInit,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ListDetailLayoutComponent } from '../../common/components/list-detail-layout/list-detail-layout.component';
import { HeaderActionsDirective } from '../../common/directives/header-actions.directive';
import { UrlTabsDirective } from '../../common/directives/url-tabs.directive';
import { AppConfigService } from '../../common/services/app-config.service';
import { AttributeCatalogService } from '../../common/services/attribute-catalog.service';
import { PAGE_TABS } from '../../navigation';
import { ItemSyncDialogComponent } from '../item-sync-dialog/item-sync-dialog.component';
import { CreateItemDialogComponent } from './create-item-dialog/create-item-dialog.component';
import { DeleteItemDialogComponent } from './delete-item-dialog/delete-item-dialog.component';
import { EditItemDialogComponent } from './edit-item-dialog/edit-item-dialog.component';
import { ItemDetailComponent } from './item-detail/item-detail.component';
import { RenameItemDialogComponent } from './rename-item-dialog/rename-item-dialog.component';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { MenuItem, PrimeTemplate, TreeNode } from 'primeng/api';
import { TreeNodeSelectEvent, TreeNodeUnSelectEvent } from 'primeng/tree';

import { ItemDetails } from '../../common/models/item-details';
import { ItemTree, ItemTreeSortMode } from '../../common/models/item-tree';
import { ItemState } from '../../common/models/stream-topic';
import { ItemsApiService } from '../../common/services/items-api.service';
import { LogService } from '../../common/services/log.service';
import { SharedService } from '../../common/services/shared.service';
import { StreamService } from '../../common/services/stream.service';
import { UserPreferencesService } from '../../common/services/user-preferences.service';
import { ViewportService } from '../../common/services/viewport.service';

import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { Bind } from 'primeng/bind';
import { ButtonDirective } from 'primeng/button';
import { Menu } from 'primeng/menu';
import { Ripple } from 'primeng/ripple';
import { Tab, TabList, TabPanel, TabPanels, Tabs } from 'primeng/tabs';
import { ToggleSwitch } from 'primeng/toggleswitch';
import { Tooltip } from 'primeng/tooltip';
import { Tree } from 'primeng/tree';
import { Subscription } from 'rxjs';
import { RecordListComponent } from '../../common/components/record-list/record-list.component';
import { RecordGroup } from '../../common/models/record-list';
import { injectTranslate, rebuildOnLangChange } from '../../common/utils/translate.utils';
import { findAndExpandNodeByPath } from './item-tree-path.utils';
import { LoadOrderedTreeNode, markLoadOrder, sortTree } from './item-tree-sort.utils';
import { MonitoredItem, monitoredItemRecord } from './monitored-item-records';

@Component({
  selector: 'app-items',
  templateUrl: 'item-tree.component.html',
  styleUrls: ['item-tree.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HeaderActionsDirective,
    UrlTabsDirective,
    Bind,
    Tabs,
    TabList,
    Ripple,
    Tab,
    TabPanels,
    TabPanel,
    ButtonDirective,
    Tooltip,
    Tree,
    PrimeTemplate,
    ToggleSwitch,
    FormsModule,
    NgTemplateOutlet,
    RecordListComponent,
    TranslatePipe,
    CreateItemDialogComponent,
    ItemDetailComponent,
    ListDetailLayoutComponent,
    EditItemDialogComponent,
    RenameItemDialogComponent,
    DeleteItemDialogComponent,
    ItemSyncDialogComponent,
    Menu,
  ],
})
export class ItemTreeComponent implements OnInit {
  readonly tabs = PAGE_TABS.items;
  /** Id of the shown tab. */
  protected readonly activeTab = signal<string | number | undefined>(this.tabs[0].id);
  /** Called imperatively from itemActionsMenuItems' Edit/Rename/Copy
   *  commands - see EditItemDialogComponent.open()'s doc comment for why.
   *  renameItemDialog is also read directly from the template, for the
   *  failed/copy-references badges next to the "more actions" button (see
   *  RenameItemDialogComponent's own doc comment on why those live here
   *  instead of inside that component's own dialogs). */
  private readonly editItemDialog = viewChild(EditItemDialogComponent);
  readonly renameItemDialog = viewChild(RenameItemDialogComponent);
  private readonly deleteItemDialog = viewChild(DeleteItemDialogComponent);
  private readonly syncItemsDialog = viewChild(ItemSyncDialogComponent);
  readonly phone = inject(ViewportService).phone;

  readonly itemcount = signal(0);
  readonly itemdetails = signal<ItemDetails>(<ItemDetails>{});
  readonly itemdetailsloaded = signal(false);
  /** Whether the details cover the tree on phones. */
  readonly detailOpen = signal(false);
  /** Deep link to the shown item, see the `select` parameter in ngOnInit(). */
  readonly detailQuery = computed(() => {
    const path = this.itemdetails().path;
    return path ? '?select=' + encodeURIComponent(path) : '';
  });

  /** Bound to <app-create-item-dialog>'s [(visible)] - everything else about
   *  the create-item flow (fields, validation, submission) is self-contained
   *  there now. */
  readonly newItem_display = signal(false);

  /** Bound to <app-edit-item-dialog>'s [(visible)] - everything else about
   *  the edit-item flow (fields, validation, submission) is self-contained
   *  there now. */
  readonly editItem_display = signal(false);

  /** Bound to <app-rename-item-dialog>'s [(visible)] - everything else
   *  about the rename/copy flow (fields, validation, submission, the three
   *  satellite dialogs) is self-contained there now. */
  readonly renameItem_display = signal(false);
  /** Bound to <app-rename-item-dialog>'s [isCopy] - set by the "⋮" menu's
   *  Rename/Copy commands right before calling open(), see
   *  itemActionsMenuItems below. */
  readonly renameItemIsCopy = signal(false);

  /** Bound to <app-delete-item-dialog>'s [(visible)] - everything else
   *  about the delete flow (reference checks, cleanup, confirmation) is
   *  self-contained there now. */
  readonly deleteItem_display = signal(false);

  /** Delegate to SharedService so the list survives navigation.
   *  monitoredItemsList is a signal, so reading it here (from a getter invoked
   *  during template evaluation) keeps this reactive under OnPush. */
  get monitoredItems(): MonitoredItem[] {
    return this.shared.monitoredItemsList();
  }

  /** Paths of the monitored items; unchanged as long as only their data changes. */
  private readonly monitoredPaths = computed(
    () => this.shared.monitoredItemsList().map(([path]) => path),
    { equal: (a, b) => a.length === b.length && a.every((path, i) => path === b[i]) },
  );
  /** Stream subscriptions of the monitored items by path. */
  private readonly monitorSubscriptions = new Map<string, Subscription>();

  private readonly router = inject(Router);
  private readonly translateKey = injectTranslate();
  /** Monitored items as phones show them. */
  protected readonly monitoredRecords = computed<RecordGroup[]>(() => [
    {
      records: this.shared
        .monitoredItemsList()
        .map((item) =>
          monitoredItemRecord(item, this.translateKey(), (time) =>
            this.shared.displayDateTime(time),
          ),
        ),
    },
  ]);

  /** Item tree as the server sent it, each node stamped with its load position. */
  filesTree0: LoadOrderedTreeNode[] = [];
  readonly filteredTree = signal<{}[]>([]);
  readonly searchStart_param = signal<object>({});
  readonly treeIsFiltered = signal(false);
  selectedFile!: TreeNode;
  /** Height (px) of a row, which virtual scrolling also uses to compute how many rows fit. */
  protected readonly treeRowHeight = computed(() => (this.phone() ? 25 : 18));

  private readonly destroyRef = inject(DestroyRef);
  private itemsApi = inject(ItemsApiService);
  private translate = inject(TranslateService);
  private readonly attributeCatalogService = inject(AttributeCatalogService);
  private streamService = inject(StreamService);
  public shared = inject(SharedService);
  private titleService = inject(Title);
  private appConfig = inject(AppConfigService);
  private readonly log = inject(LogService);
  private readonly route = inject(ActivatedRoute);
  private readonly userPreferences = inject(UserPreferencesService);
  private readonly viewport = inject(ViewportService);

  /** Sibling order of the tree view, remembered across page loads. */
  readonly treeSortMode = signal<ItemTreeSortMode>(this.userPreferences.itemTreeSortMode);

  constructor() {
    effect(() => {
      const paths = new Set(this.monitoredPaths());
      untracked(() => this.syncMonitorSubscriptions(paths));
    });
    this.destroyRef.onDestroy(() => this.syncMonitorSubscriptions(new Set()));
  }

  static htmlDecode(input: string): string {
    if (!input) return '';
    // DOMParser creates an inert document — scripts are not executed and
    // resources are not loaded. textContent extracts plain text only.
    return new DOMParser().parseFromString(input, 'text/html').documentElement.textContent ?? '';
  }

  public setTitle(newTitle: string) {
    this.titleService.setTitle(newTitle);
  }

  ngOnInit() {
    this.log.log('ItemTreeComponent.ngOnInit:');

    this.setTitle(this.translate.instant('ITEMS.ITEMS'));
    this.getItemtree(this.route.snapshot.queryParamMap.get('select') ?? undefined);
    this.attributeCatalogService.loadAttributeCatalog();
    this.fetchMissingMonitoredData();

    // Only build eagerly if the initial translation file has already
    // loaded (same guard as top-navigation's loggedIn$ handler) - otherwise
    // translate.instant() below would return raw i18n keys, and rely on
    // onLangChange below to build once it arrives instead.
    if (this.translate.currentLang) {
      this.buildItemActionsMenu();
    }
    rebuildOnLangChange(this.translate, this.destroyRef, () => this.buildItemActionsMenu());
  }

  /** Subscribes the monitored items that are not yet subscribed, and releases those no longer monitored. */
  private syncMonitorSubscriptions(paths: ReadonlySet<string>) {
    for (const [path, subscription] of this.monitorSubscriptions) {
      if (paths.has(path)) continue;
      subscription.unsubscribe();
      this.monitorSubscriptions.delete(path);
    }
    for (const path of paths) {
      if (this.monitorSubscriptions.has(path)) continue;
      this.monitorSubscriptions.set(
        path,
        this.streamService
          .watchItem({ path })
          .subscribe((state) => this.showMonitoredState(path, state)),
      );
    }
  }

  /** Rebuilding filteredTree (via structuredClone in filterNodes()) creates new
   *  TreeNode objects, so any prior selection no longer matches by reference and
   *  the details panel appears to lose its selection. Pass selectPath (e.g. the
   *  path just created) to re-resolve and re-select the equivalent node by path
   *  once the new tree is in place. */
  getItemtree(selectPath?: string) {
    this.itemsApi
      .getItemTree()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          const [itemcount, tree] = response as [number, ItemTree];
          this.itemcount.set(itemcount);
          this.filesTree0 = markLoadOrder(tree);
          this.filterNodes('');
          this.searchStart_param.set({
            number: String(Number(this.appConfig.itemtreeSearchstart) || 3),
          });
          if (selectPath) {
            this.selectNodeByPath(selectPath);
          }
        },
        error: (error) => {
          this.log.log('ERROR: ItemsComponent: itemsApi.getItemTree():');
          this.log.log(error);
        },
      });
  }

  /** Leaves the monitored items and shows an item in the tree. */
  protected async showItem(path: string): Promise<void> {
    await this.router.navigate(['/items']);
    this.selectNodeByPath(path);
  }

  private selectNodeByPath(path: string) {
    const node = findAndExpandNodeByPath(
      this.filteredTree() as (TreeNode & { path: string })[],
      path,
    );
    if (node) {
      this.selectedFile = node;
      this.detailOpen.set(true);
      this.getDetails(path);
    }
  }

  sortMonitoredItems() {
    this.shared.monitoredItemsList.update((items) =>
      [...items].sort((a, b) =>
        a[0].toLowerCase() > b[0].toLowerCase()
          ? 1
          : b[0].toLowerCase() > a[0].toLowerCase()
            ? -1
            : 0,
      ),
    );
  }

  remove_none(caller: string) {
    const caller_array = caller.split(':');
    if (caller_array.length === 1 || caller_array[1].toLowerCase() === 'none') {
      return caller_array[0];
    }
    return caller;
  }

  private showMonitoredState(path: string, state: ItemState) {
    this.setMonitoredData(path, {
      ...state,
      last_update_by: this.remove_none(state.last_update_by),
      last_change_by: this.remove_none(state.last_change_by),
    });
  }

  /** Requests the details of the monitored items without data, so that they show
   *  a value even while the stream is unavailable. Data of the stream wins. */
  private fetchMissingMonitoredData() {
    const hasNoData = ([, data]: MonitoredItem) => Object.keys(data).length === 0;
    for (const [path] of this.shared.monitoredItemsList().filter(hasNoData)) {
      this.itemsApi
        .getItemDetails(path)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((response) => {
          const details = (response as ItemDetails[])[0];
          const item = this.shared.monitoredItemsList().find(([itemPath]) => itemPath === path);
          if (!details || !item || !hasNoData(item)) return;
          const value = ItemTreeComponent.htmlDecode(String(details.value));
          this.setMonitoredData(path, this.monitoredData({ ...details, value }));
        });
    }
  }

  /** The part of the item details that the list of monitored items shows. */
  private monitoredData(details: ItemDetails): Record<string, unknown> {
    return {
      value: details.value,
      last_update: details.last_update,
      last_change: details.last_change,
      last_update_by: details.updated_by,
      last_change_by: details.changed_by,
    };
  }

  /** Replaces the data of a monitored item in the shared list; the other entries stay untouched. */
  private setMonitoredData(path: string, data: Record<string, unknown>) {
    this.shared.monitoredItemsList.update((items) =>
      items.map((item) => (item[0] === path ? [path, data] : item)),
    );
  }

  monitorItem(path: string, monitorIt: boolean) {
    // path = 'wohnung.buero.schreibtischleuchte.onoff';

    this.log.log('monitorItem: path=' + path + ', monitorIt=' + String(monitorIt));
    if (monitorIt) {
      // start monitoring the item

      // this.getDetails(path);

      const monItem: MonitoredItem = [path, this.monitoredData(this.itemdetails())];
      this.shared.monitoredItemsList.update((items) => [...items, monItem]);
      this.sortMonitoredItems();
    } else {
      // stop monitoring the item — removes all entries with this path, not just the first
      this.shared.monitoredItemsList.update((items) => items.filter((item) => item[0] !== path));
    }
  }

  isItemMonitored(path: string) {
    return this.shared.monitoredItemsList().some((item) => item[0] === path);
  }

  getDetails(path: string) {
    this.log.log('ItemTreeComponent.getDetails: ' + path);
    this.log.warn('- this', this);
    if (path !== undefined) {
      this.itemsApi
        .getItemDetails(path)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (response) => {
            const details = (response as ItemDetails[])[0];
            details.value = ItemTreeComponent.htmlDecode(String(details.value));
            details.last_value = ItemTreeComponent.htmlDecode(details.last_value);
            details.previous_value = ItemTreeComponent.htmlDecode(details.previous_value);

            details.eval = ItemTreeComponent.htmlDecode(details.eval);

            details.hysteresis_input = ItemTreeComponent.htmlDecode(details.hysteresis_input);
            details.hysteresis_upper_threshold = ItemTreeComponent.htmlDecode(
              details.hysteresis_upper_threshold,
            );
            details.hysteresis_lower_threshold = ItemTreeComponent.htmlDecode(
              details.hysteresis_lower_threshold,
            );

            details.on_change = ItemTreeComponent.htmlDecode(details.on_change);
            details.on_update = ItemTreeComponent.htmlDecode(details.on_update);
            details.crontab = ItemTreeComponent.htmlDecode(details.crontab);

            if (details.type === 'bool') {
              details.value = String(details.value).toLowerCase() === 'true';
            }
            this.showDetails(details);

            this.log.warn('getDetails', details.logics);
          },
          error: (error) => {
            this.log.log('ERROR: ItemsComponent: itemsApi.getItemDetails():');
            this.log.log(error);
          },
        });
    } else {
      this.showDetails();
    }
  }

  showDetails(response?: unknown) {
    this.log.log('showDetails:');
    this.log.log({ response });

    if (response === undefined) {
      const details = <ItemDetails>{};
      details.config = {};
      this.itemdetails.set(details);
    } else {
      this.itemdetails.set(response as ItemDetails);
    }
    this.itemdetailsloaded.set(true);
  }

  /* ----------------------------------------------
   * For PrimeNG Tree:
   */

  /** appConfig.itemtreeSearchstart is undefined until the async
   *  /api/server/info response patches it in — Number(undefined) is
   *  NaN, and every comparison with NaN is false, so typing before that
   *  response lands would silently never filter at all. Falls back to
   *  AppConfigService's own DEFAULT_CONFIG value (3) for that window. */
  filterTree(treeModel: unknown, value: string) {
    const threshold = Number(this.appConfig.itemtreeSearchstart) || 3;
    if (value.length >= threshold) {
      this.filterNodes(value);
    } else {
      this.filterNodes('');
    }
  }

  filterNodes(value: string) {
    value = value.toLowerCase();
    const tree = sortTree(structuredClone(this.filesTree0), this.treeSortMode());
    if (value && value !== '') {
      this.prune(tree as TreeNode[], value);
      this.filteredTree.set(tree);
      this.treeIsFiltered.set(true);
      this.expandAll();
    } else {
      this.filteredTree.set(tree);
      this.treeIsFiltered.set(false);
    }
  }

  /** Switches the sibling order of the shown tree in place (expanded and selected nodes stay) and remembers it. */
  setTreeSortMode(mode: ItemTreeSortMode) {
    this.treeSortMode.set(mode);
    this.userPreferences.setItemTreeSortMode(mode);
    this.filteredTree.set([...sortTree(this.filteredTree() as LoadOrderedTreeNode[], mode)]);
  }

  clearFilter(event: unknown, filter: { value: string }) {
    filter.value = '';
    this.filterTree(event, filter.value);
    this.itemdetailsloaded.set(false);
  }

  /** Removes every node (and its whole subtree) that neither matches
   *  *filter* itself nor has any descendant that does, mutating *array*
   *  in place. Recurses into children BEFORE deciding whether to keep
   *  the node, and never returns early out of the loop — every sibling
   *  at every level gets evaluated, regardless of where a match is
   *  found elsewhere in the tree. */
  prune(array: TreeNode[], filter: string): boolean {
    let anyKept = false;
    for (let i = array.length - 1; i >= 0; i--) {
      const obj = array[i];
      if (obj.children) {
        this.prune(obj.children, filter);
      }
      const ownMatch = (obj.label ?? '').toLowerCase().indexOf(filter) !== -1;
      const hasMatchingChildren = (obj.children?.length ?? 0) > 0;
      if (ownMatch || hasMatchingChildren) {
        anyKept = true;
      } else {
        array.splice(i, 1);
      }
    }
    return anyKept;
  }

  nodeSelect(event: TreeNodeSelectEvent) {
    const node = event.node as TreeNode & { path: string };
    this.log.log('Node Selected: ' + node.label);
    this.itemdetailsloaded.set(false);
    this.detailOpen.set(true);
    this.getDetails(node.path);
  }

  /** Tapping the selected node again: on phones it reopens the details the user came back from. */
  nodeUnselect(event: TreeNodeUnSelectEvent) {
    if (this.viewport.phone()) {
      this.selectedFile = event.node;
      this.nodeSelect(event);
    }
  }

  expandAll() {
    this.setAllExpanded(true);
  }

  collapseAll() {
    this.setAllExpanded(false);
  }

  /** Publishes a new array, because the tree only renders its rows anew for a new value. */
  private setAllExpanded(expanded: boolean) {
    const nodes = this.filteredTree() as TreeNode[];
    nodes.forEach((node) => this.expandRecursive(node, expanded));
    this.filteredTree.set([...nodes]);
  }

  private expandRecursive(node: TreeNode, isExpand: boolean) {
    node.expanded = isExpand;
    if (node.children) {
      node.children.forEach((childNode) => {
        this.expandRecursive(childNode, isExpand);
      });
    }
  }

  /** Menu model for the "more actions" (⋮) popup — Edit/Rename/Copy/Delete,
   *  replacing what used to be four separate buttons in the item-detail card's
   *  header, which didn't scale to narrow/mobile layouts. None of the entries
   *  are individually disabled: a disabled PrimeNG MenuItem doesn't fire its
   *  click handler at all, so there'd be no way to explain why short of a
   *  tooltip on a disabled element, which has its own hover problems (see the
   *  standalone Copy button's earlier fix, before it moved in here). Copy
   *  always opens its dialog and explains a non-persisted item's disabled
   *  state inline in the dialog body instead.
   *
   *  A signal set once by buildItemActionsMenu(), not a getter: a getter
   *  re-evaluated on every change-detection tick returns a brand-new array
   *  of brand-new object literals each time, and PrimeNG's p-menu renders
   *  [model] via *ngFor with no trackBy - it can't tell that "new" array
   *  apart from a different one, so it tears down and rebuilds every <li>
   *  (and its click listener) on every unrelated CD tick that happens while
   *  the popup is open (e.g. a stream-pushed monitored-item update). If
   *  that teardown lands between a real click's mousedown and mouseup,
   *  Chrome drops the click entirely instead of retargeting it - a silent
   *  no-op, confirmed live via DOM/click instrumentation, not fixable by
   *  waiting since the rebuilds aren't on a fixed schedule.
   *
   *  Plain signal(), not computed() - nothing this depends on is itself a
   *  signal (rebuilds are triggered by ngOnInit and translate.onLangChange,
   *  an RxJS event), so there's no signal dependency for computed() to
   *  track. See rename-item-dialog.component.ts's renameItemParentTreeNodes
   *  for the computed() counterpart, used there because that value derives
   *  from a real signal input. */
  readonly itemActionsMenuItems = signal<MenuItem[]>([]);
  /** Commands of the tree that have no button of their own on phones. */
  readonly treeMenuItems = signal<MenuItem[]>([]);

  openTreeMenu(event: Event, menu: Menu): void {
    const alphabetical = this.treeSortMode() === 'alphabetical';
    this.treeMenuItems.set([
      {
        label: this.translate.instant('ITEMS.EXPAND ALL'),
        icon: 'fas fa-folder-open',
        command: () => this.expandAll(),
      },
      {
        label: this.translate.instant('ITEMS.REDUCE ALL'),
        icon: 'fas fa-folder',
        command: () => this.collapseAll(),
      },
      {
        label: this.translate.instant('ITEMS.SORT ALPHABETICAL'),
        icon: alphabetical ? 'fas fa-check-square' : 'far fa-square',
        command: () => this.setTreeSortMode(alphabetical ? 'load' : 'alphabetical'),
      },
      {
        label: this.translate.instant('ITEMS.SYNC_NEW_ITEMS'),
        icon: 'fas fa-file-export',
        command: () => this.syncItemsDialog()?.open(),
      },
    ]);
    menu.toggle(event);
  }

  private buildItemActionsMenu() {
    this.itemActionsMenuItems.set([
      {
        label: this.translate.instant('BUTTON.EDIT'),
        icon: 'pi pi-pencil',
        command: () => this.editItemDialog()?.open(),
      },
      {
        label: this.translate.instant('BUTTON.RENAME'),
        icon: 'pi pi-arrow-right-arrow-left',
        command: () => {
          this.renameItemIsCopy.set(false);
          this.renameItemDialog()?.open();
        },
      },
      {
        label: this.translate.instant('BUTTON.COPY'),
        icon: 'pi pi-copy',
        command: () => {
          this.renameItemIsCopy.set(true);
          this.renameItemDialog()?.open();
        },
      },
      { separator: true },
      {
        label: this.translate.instant('BUTTON.DELETE'),
        icon: 'pi pi-trash',
        styleClass: 'menu-item-danger',
        command: () => this.deleteItemDialog()?.open(),
      },
    ]);
  }

  /** deleted output handler for <app-delete-item-dialog> - nothing to
   *  re-select after a delete (unlike create/rename/copy), just clear the
   *  now-gone item's details and reload the tree. */
  onItemDeleted() {
    this.detailOpen.set(false);
    this.showDetails();
    this.getItemtree();
  }
}
