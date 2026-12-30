import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** "Ao aceitar, você concorda com os Termos de uso e a Política de privacidade." */
@Component({
  selector: 'app-invite-legal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  host: { class: 'iv-legal' },
  template: `
    {{ when() }}, você concorda com os
    <a routerLink="/termos-de-uso" target="_blank" rel="noopener">Termos de uso</a>
    e a
    <a routerLink="/politica-de-privacidade" target="_blank" rel="noopener"
      >Política de privacidade</a
    >.
  `,
})
export class InviteLegal {
  readonly when = input('Ao aceitar');
}
