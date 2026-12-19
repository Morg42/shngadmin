import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  effect,
  inject,
  input,
  output,
  TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { MenuItem, SelectItem } from 'primeng/api';
import { ButtonDirective } from 'primeng/button';
import { Listbox } from 'primeng/listbox';
import { Menu } from 'primeng/menu';
import { HeaderActionsDirective } from '../../directives/header-actions.directive';
import { RecordGroup } from '../../models/record-list';
import { PaneStackService } from '../../services/pane-stack.service';
import { ViewportService } from '../../services/viewport.service';
import { injectTranslate } from '../../utils/translate.utils';
import { RecordListComponent } from '../record-list/record-list.component';

/**
 * Page with a list of files and an editor for the chosen one (items, structs,
 * scenes, functions): side by side, or on phones as two pages. There the
 * header row of the list has the button for a new file and a menu with the
 * other actions on all files, that of the editor has save and a menu.
 *
 * The host reads and writes the files. Content:
 *
 *   <ng-template #editor>  the editor; created anew when the layout changes
 *   slot="file-label"      path of the open file, on wider screens
 */
@Component({
  selector: 'app-file-editor-layout',
  templateUrl: './file-editor-layout.component.html',
  styleUrl: './file-editor-layout.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ButtonDirective,
    FormsModule,
    HeaderActionsDirective,
    Listbox,
    Menu,
    NgTemplateOutlet,
    RecordListComponent,
    TranslatePipe,
  ],
})
export class FileEditorLayoutComponent {
  protected readonly phone = inject(ViewportService).phone;
  private readonly panes = inject(PaneStackService);
  private readonly translateKey = injectTranslate();

  /** Page header; without it there is no header row. */
  readonly title = input<string>();
  readonly listTitle = input.required<string>();
  /** Classes of the icon beside the title of the list. */
  readonly listIcon = input('fa fa-sitemap');
  /** Files, with their full name as value. */
  readonly files = input.required<readonly SelectItem<string>[]>();
  /** Entry of *files* that is marked in the list. */
  readonly selected = input<SelectItem<string>>();
  /** Full name of the file in the editor; empty while there is none. */
  readonly file = input.required<string>();
  /** True while the text differs from the file. */
  readonly unsaved = input.required<boolean>();
  /** Caption of the button for a new file. */
  readonly newLabel = input.required<string>();
  /** Puts the buttons for a new file and for deleting above the list, on wider screens. */
  readonly newAboveList = input(false);
  /** Actions on all files. */
  readonly pageActions = input<readonly MenuItem[]>([]);
  /** Further actions on the open file. */
  readonly fileActions = input<readonly MenuItem[]>([]);

  readonly fileSelected = output<SelectItem<string>>();
  readonly create = output<void>();
  readonly save = output<void>();
  readonly discard = output<void>();
  readonly deleteFile = output<void>();
  readonly help = output<void>();

  protected readonly editor = contentChild.required<TemplateRef<unknown>>('editor');
  private readonly recordList = viewChild(RecordListComponent);

  protected readonly listOptions = computed(() => [...this.files()]);
  protected readonly records = computed<RecordGroup[]>(() => [
    {
      records: this.files().map(({ label, value }) => ({
        id: value,
        name: label ?? value,
        fields: [],
      })),
    },
  ]);
  /** Last file whose page was opened; keeps a page the user has left closed. */
  private openedFile = '';

  protected readonly pageMenuItems = computed<MenuItem[]>(() => [...this.pageActions()]);

  protected readonly moreMenuItems = computed<MenuItem[]>(() => {
    const translate = this.translateKey();
    return [
      {
        label: translate('BUTTON.DISCARD'),
        disabled: !this.unsaved(),
        command: () => this.discard.emit(),
      },
      ...this.fileActions().map(({ label, disabled, command }) => ({ label, disabled, command })),
      {
        label: translate('BUTTON.DELETE'),
        disabled: !this.file(),
        command: () => this.deleteFile.emit(),
      },
      { separator: true },
      { label: translate('BUTTON.HELP'), command: () => this.help.emit() },
    ];
  });

  constructor() {
    // Files opened by a link, and new ones, are not picked from the list
    effect(() => {
      const file = this.file();
      const list = this.recordList();
      const listed = this.files().some(({ value }) => value === file);
      if (list && listed && file !== this.openedFile) {
        this.openedFile = file;
        untracked(() => list.show(file));
      }
    });
    effect(() => {
      const list = this.recordList();
      if (list && !list.pageOpen() && !this.panes.hasDraft() && this.unsaved()) {
        untracked(() => this.discard.emit());
      }
    });
  }

  /** Reads the file whose page the user has opened on a phone. */
  protected pick(name: string): void {
    const file = this.files().find(({ value }) => value === name);
    if (!file) return;
    this.openedFile = name;
    this.fileSelected.emit(file);
  }
}
