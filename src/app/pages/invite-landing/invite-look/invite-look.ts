import { ChangeDetectionStrategy, Component, ViewEncapsulation } from '@angular/core';
import { holdDarkWhileAlive } from '../../../services/theme.service';

/**
 * The look of every invite page (`/convite`, `/convite/codigo`, `/convite/cadastro`): dark, as the
 * log-in is, with the shared `iv-` pieces. The styles are not encapsulated so the pages drawn
 * inside use them; they leave with the page, since these routes are lazy.
 */
@Component({
  selector: 'app-invite-look',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  styleUrl: './invite-look.css',
  host: { class: 'iv dark bg-canvas text-fg' },
  template: '<ng-content />',
})
export class InviteLook {
  constructor() {
    holdDarkWhileAlive();
  }
}
