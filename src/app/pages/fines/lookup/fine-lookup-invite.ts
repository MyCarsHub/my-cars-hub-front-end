import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';

import { ConfirmDialog } from '../../../components/core/confirm-dialog/confirm-dialog';
import { TURN_ON_QUERY } from './fine-lookup-copy';
import { injectTurnOnInvite } from './lookup-turn-on-invite';

/**
 * O convite de uma linha para ligar a busca automática, em Nova multa e nas multas de um veículo. Só
 * aparece para quem pode ligar agora (`injectTurnOnInvite`) e leva à folha da página Multas. Com
 * `unsaved`, pergunta antes de sair: o que foi digitado não some sem aviso.
 */
@Component({
  selector: 'app-fine-lookup-invite',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ConfirmDialog],
  host: { class: 'block', '[class.hidden]': '!invited()' },
  template: `
    @if (invited()) {
      <div class="fade-in flex min-h-14 items-center justify-between gap-3 rounded-[1.75rem] bg-surface py-1.5 pr-1.5 pl-4.5" data-lookup-invite>
        <p class="min-w-0 text-sm leading-5 text-pretty text-fg">{{ text() }}</p>
        <button
          type="button"
          class="press inline-flex h-11 shrink-0 cursor-pointer items-center rounded-full bg-fg px-5 text-base font-medium text-canvas
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          aria-label="Ligar a busca automática de multas"
          (click)="press()"
        >Ligar</button>
      </div>
      <app-confirm-dialog
        [open]="asking()"
        title="Sair sem salvar a multa?"
        message="O que você digitou aqui se perde. Para guardar, salve a multa antes de ligar a busca."
        confirmLabel="Sair sem salvar"
        cancelLabel="Continuar aqui"
        variant="danger"
        (confirmed)="go()"
        (cancelled)="asking.set(false)"
      />
    }
  `,
})
export class FineLookupInvite {
  readonly text = input.required<string>();
  /** Há algo digitado na página. */
  readonly unsaved = input(false, { transform: booleanAttribute });

  protected readonly invited = injectTurnOnInvite();
  protected readonly asking = signal(false);
  private readonly router = inject(Router);

  protected press(): void {
    if (this.unsaved()) this.asking.set(true);
    else this.go();
  }

  protected go(): void {
    this.asking.set(false);
    void this.router.navigate(['/multas'], { queryParams: TURN_ON_QUERY });
  }
}
