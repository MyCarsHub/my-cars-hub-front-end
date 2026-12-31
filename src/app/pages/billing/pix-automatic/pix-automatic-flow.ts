import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { ResultSheet, ResultStep } from '../../../components/core/result-sheet/result-sheet';
import { PixAutomaticDesk } from './pix-automatic-desk';

const AUTHORISED: readonly ResultStep[] = [
  {
    icon: 'receipt',
    title: 'A fatura sai no dia de sempre',
    detail: 'Cobramos o valor dela, não o máximo autorizado',
  },
  { icon: 'bell', title: 'Seu banco avisa antes', detail: 'Um aviso antes de cada débito' },
  {
    icon: 'calendar',
    title: 'O débito sai uns 3 dias depois da fatura',
    detail: 'Esse prazo é do banco e não é atraso',
  },
];

/** A autorização do Pix Automático: a folha antes do banco, a espera na volta e o fim. */
@Component({
  selector: 'app-pix-automatic-flow',
  imports: [AlertBanner, BottomSheet, Button, Icon, ResultSheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents', '(window:pageshow)': 'cameBack($event)' },
  template: `
    @switch (desk.back()) {
      @case ('waiting') {
        <app-alert-banner
          class="mb-4 block"
          variant="info"
          message="Esperando seu banco confirmar a autorização. Esta página se atualiza sozinha."
          data-testid="pix-auto-waiting"
        />
      }
      @case ('late') {
        <app-alert-banner class="mb-4 block" variant="info" data-testid="pix-auto-late">
          Seu banco ainda não confirmou. Pode levar alguns minutos, e sua forma de pagamento só muda
          depois disso.
          <button
            type="button"
            class="block min-h-11 font-semibold underline underline-offset-4"
            (click)="desk.checkAgain()"
            data-testid="pix-auto-check"
          >
            Verificar de novo
          </button>
        </app-alert-banner>
      }
      @case ('discarded') {
        <app-alert-banner class="mb-4 block" variant="warning" data-testid="pix-auto-discarded">
          A autorização não foi confirmada. {{ desk.discarded() }}
        </app-alert-banner>
      }
      @case ('short') {
        <app-alert-banner
          class="mb-4 block"
          variant="warning"
          message="Seu banco confirmou a autorização, mas o máximo dela não cobre a próxima cobrança."
          data-testid="pix-auto-short"
        />
      }
      @case ('cancelled') {
        <app-alert-banner
          class="mb-4 block"
          variant="info"
          message="Você voltou sem autorizar o Pix Automático. Nada mudou e nada foi cobrado."
          data-testid="pix-auto-cancelled"
        />
      }
      @case ('done') {
        <app-result-sheet
          kind="success"
          lead="Pix Automático"
          title="autorizado"
          message="Ele agora é a forma de pagamento da sua assinatura."
          stepsTitle="Como funciona agora"
          [steps]="steps"
          actionLabel="Entendi"
          (action)="done.requestClose()"
          (closed)="desk.dismissReturn()"
          data-testid="pix-auto-done"
          #done
        />
      }
    }

    @if (desk.open() && desk.offer(); as offer) {
      <app-bottom-sheet
        [title]="offer.again ? 'Autorizar de novo' : 'Pix Automático'"
        [subtitle]="subtitle()"
        [busy]="desk.busy()"
        (closed)="desk.close()"
      >
        <div class="flex flex-col gap-5" data-testid="pix-auto-sheet">
          @if (offer.max; as max) {
            <div>
              <p class="text-sm text-fg-muted">Máximo por cobrança</p>
              <p
                class="mt-1 text-4xl leading-none font-medium tracking-tight text-fg tabular-nums"
                data-testid="pix-auto-max"
              >
                {{ max }}
              </p>
              <p class="mt-2 text-sm text-fg-muted">
                Seu banco vai mostrar esse valor. É só o teto: cobramos o valor da sua fatura.
              </p>
            </div>
          } @else {
            <p class="text-base text-fg-body" data-testid="pix-auto-max">
              Seu banco vai mostrar um valor máximo. É só o teto: cobramos o valor da sua fatura.
            </p>
          }
          <ul class="flex flex-col gap-3.5">
            @for (fact of facts; track fact.title) {
              <li class="flex items-start gap-3">
                <app-icon class="mt-0.5 text-fg-muted" [name]="fact.icon" />
                <p class="min-w-0 text-base leading-snug text-fg">
                  {{ fact.title }}
                  <span class="block text-sm text-fg-muted">{{ fact.detail }}</span>
                </p>
              </li>
            }
          </ul>
          @if (desk.failure(); as why) {
            <app-alert-banner variant="error" [message]="why.text" data-testid="pix-auto-error" />
          }
        </div>
        <div sheetFooter class="grid grid-cols-1 gap-2.5">
          @if (desk.failure()?.retry === false) {
            @if (desk.failure()?.help) {
              <button
                appButton
                type="button"
                full
                (click)="askHelp()"
                data-testid="pix-auto-sheet-help"
              >
                Falar com o suporte
              </button>
            }
            <button
              appButton="neutral"
              type="button"
              full
              (click)="desk.close()"
              data-testid="pix-auto-close"
            >
              Entendi
            </button>
          } @else {
            <button
              appButton
              type="button"
              full
              data-autofocus
              [phase]="desk.busy() ? 'busy' : 'idle'"
              (click)="desk.authorize()"
              data-testid="pix-auto-authorize"
            >
              Autorizar no banco
            </button>
          }
        </div>
      </app-bottom-sheet>
    }

    @if (desk.planRefusal(); as why) {
      <app-bottom-sheet
        title="O Pix Automático não cobre este plano"
        (closed)="desk.planRefusal.set(null)"
      >
        <p class="text-base text-fg-body" data-testid="pix-auto-plan-refused">{{ why }}</p>
        <div sheetFooter class="grid grid-cols-1 gap-2.5">
          @if (canUpdateCard()) {
            <button
              appButton
              type="button"
              full
              (click)="changeToCard()"
              data-testid="pix-auto-plan-card"
            >
              Trocar para cartão
            </button>
          }
          <button
            appButton="neutral"
            type="button"
            full
            (click)="desk.planRefusal.set(null)"
            data-testid="pix-auto-plan-close"
          >
            {{ canUpdateCard() ? 'Agora não' : 'Entendi' }}
          </button>
        </div>
      </app-bottom-sheet>
    }
  `,
})
export class PixAutomaticFlow {
  protected readonly desk = inject(PixAutomaticDesk);
  protected readonly steps = AUTHORISED;
  protected readonly facts = [
    { icon: 'check-circle', title: 'Nada é cobrado agora', detail: 'Este passo só autoriza' },
    ...AUTHORISED.slice(1),
  ] as const;

  readonly canUpdateCard = input(false);
  /** "Trocar para cartão": o caminho da página. */
  readonly card = output<void>();
  /** A ajuda da página. */
  readonly help = output<void>();

  protected readonly subtitle = computed(() => {
    const charge = this.desk.offer()?.yearly ? 'anuidade' : 'mensalidade';
    return `Autorize uma vez no app do seu banco. Depois a ${charge} sai sozinha, sem cartão.`;
  });

  protected askHelp(): void {
    this.desk.close();
    this.help.emit();
  }

  protected changeToCard(): void {
    this.desk.planRefusal.set(null);
    this.card.emit();
  }

  protected cameBack(event: PageTransitionEvent): void {
    if (event.persisted) this.desk.cameBack();
  }
}
