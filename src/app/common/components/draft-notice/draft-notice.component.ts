import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonDirective } from 'primeng/button';
import { PaneStackService } from '../../services/pane-stack.service';

/** Bar at the bottom of the screen that leads back to a form left with unsaved input. */
@Component({
  selector: 'app-draft-notice',
  templateUrl: './draft-notice.component.html',
  styleUrl: './draft-notice.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonDirective, TranslatePipe],
})
export class DraftNoticeComponent {
  readonly panes = inject(PaneStackService);
}
