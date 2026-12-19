import {
  ChangeDetectionStrategy,
  Component,
  inject,
  Injector,
  input,
  model,
  OnInit,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { PaneStackService } from '../../services/pane-stack.service';
import { ViewportService } from '../../services/viewport.service';

/**
 * Shows a list and the details of the selected entry: side by side, or on
 * phones as two screens, with the details covering the list until the user
 * goes back.
 *
 * Content slots: `list`, `detail`, and `detail-actions` for the buttons in the
 * header of the details.
 */
@Component({
  selector: 'app-list-detail-layout',
  templateUrl: './list-detail-layout.component.html',
  styleUrl: './list-detail-layout.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonDirective, TranslatePipe],
})
export class ListDetailLayoutComponent implements OnInit {
  private readonly injector = inject(Injector);
  readonly panes = inject(PaneStackService);
  readonly phone = inject(ViewportService).phone;

  /** Headline of the details. */
  readonly detailTitle = input('');
  /** True shows the details on phones; without effect on wider screens. */
  readonly detailOpen = model(false);
  /** Query string that selects the shown entry again after a reload; by default the URL stays as it is. */
  readonly detailQuery = input<string | undefined>(undefined);

  /** True while the details have unsaved input, which back then leaves as a draft. */
  readonly detailUnsaved = input(false);

  ngOnInit(): void {
    this.panes.register(
      {
        open: this.detailOpen,
        query: this.detailQuery,
        hasUnsavedChanges: this.detailUnsaved,
        close: () => this.detailOpen.set(false),
        reopen: () => this.detailOpen.set(true),
      },
      this.injector,
    );
  }
}
