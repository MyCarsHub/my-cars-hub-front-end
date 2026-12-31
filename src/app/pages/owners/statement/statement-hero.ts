import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { IconRow } from '../../../components/core/icon-row/icon-row';
import { PayoutHero } from '../../../components/owner-payouts/payout-hero';
import { formatBRL } from '../../../types/dashboard.types';
import type { PeriodStatement } from '../../../types/owner-period.types';
import { fullDate } from '../../../utils/owners-view';
import {
  READER_OPEN,
  READER_PARTIAL,
  READER_READY,
  heroLook,
  lateArrivals,
  nothingDueLine,
  periodWord,
  statementState,
} from '../../../utils/owner-payout-now';
import { pixDaysText } from '../../../utils/pix-days';
import { addDays, periodRange } from '../../../utils/payout-periods';

/**
 * O topo da prestação de contas no visual novo: quanto, para quem e quando dá para marcar. Fica fora
 * da folha impressa. No celular a ação mora na barra de baixo; no computador, aqui. Repassado, diz
 * também que os valores fecharam e se o Pix foi diferente do total; sem recebimento, leva às datas.
 */
@Component({
  selector: 'app-statement-hero',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, IconRow, PayoutHero],
  host: { class: 'flex flex-col gap-(--spacing-stack)' },
  template: `
    @if (nothing(); as text) {
      <section
        class="enter-up flex flex-col items-center gap-2 rounded-card bg-surface px-card py-8 text-center"
        aria-labelledby="statement-hero-title"
        data-statement-nothing
      >
        <span class="mb-2 grid size-14 place-items-center rounded-full bg-surface-strong text-fg" aria-hidden="true">
          <app-icon name="calendar" [size]="24" />
        </span>
        <h2 id="statement-hero-title" class="text-lg font-semibold text-fg text-balance">{{ text }}</h2>
        <p class="max-w-sm text-base text-fg-muted text-pretty" data-not-received>
          Sem aluguel recebido não há repasse a marcar. Os reembolsos e descontos passam para o próximo período com
          aluguel recebido.
        </p>
        @if (!readOnly()) {
          <button type="button" appButton class="mt-3 max-lg:hidden!" data-not-received-dates (click)="changeDates.emit()">
            <app-icon name="calendar" [size]="20" />Mudar datas
          </button>
        }
      </section>
    } @else {
      <app-payout-hero
        titleId="statement-hero-title"
        [title]="title()"
        [cents]="cents()"
        [state]="look()"
        data-statement-hero
      >
        <p class="mt-3 text-base text-pretty whitespace-pre-line" data-statement-hero-line>{{ line() }}</p>
        <div class="mt-4 flex flex-wrap gap-2 max-lg:hidden">
          @if ((state() === 'ready' || state() === 'early') && !readOnly()) {
            <button type="button" appButton="black" data-statement-hero-mark (click)="mark.emit()">
              <app-icon name="check" [size]="20" />Marcar como repassado
            </button>
          }
          @if (state() === 'partial' && !readOnly()) {
            <button type="button" appButton="black" data-statement-hero-settle (click)="settle.emit()">
              <app-icon name="check" [size]="20" />Repassar a diferença
            </button>
          }
          <button type="button" appButton="black" data-statement-share (click)="share.emit()">
            <app-icon name="upload" [size]="20" />Compartilhar
          </button>
        </div>
      </app-payout-hero>

      @if (difference(); as d) {
        <app-icon-row
          class="enter-up rounded-card bg-surface p-card"
          icon="alert"
          warning
          [title]="d.title"
          [detail]="d.detail"
          data-statement-difference
        />
      }
      @if (statement().status === 'PAID') {
        <p class="flex items-start gap-2.5 px-2 text-sm text-fg-muted text-pretty" data-statement-closed>
          <app-icon class="mt-0.5 flex-none" name="lock" [size]="16" />
          {{ running() ? 'O que já foi repassado está fechado. ' + running() : 'Os valores e as datas deste período estão fechados.' }}{{ readOnly() ? '' : ' Para corrigir o dia do Pix, o valor ou o comprovante, use Editar repasse nos 3 pontos.' }}
        </p>
      }
    }
  `,
})
export class StatementHero {
  readonly statement = input.required<PeriodStatement>();
  readonly today = input.required<string>();
  /** Quem só vê repasses: a linha diz o que falta e nenhum botão muda o período. */
  readonly readOnly = input(false);
  readonly mark = output<void>();
  readonly settle = output<void>();
  readonly share = output<void>();
  readonly changeDates = output<void>();

  protected readonly state = computed(() => statementState(this.statement(), this.today()));
  protected readonly look = computed(() => heroLook(this.state()));
  /** Nada entrou e nada soma: no lugar do valor, por quê e o caminho das datas. */
  protected readonly nothing = computed(() => {
    const s = this.statement();
    return nothingReceived(s) ? `Nada recebido de ${periodRange(s.period)}` : null;
  });
  protected readonly title = computed(() => {
    const s = this.statement();
    if (s.settledLater) return 'Repassado em outro período';
    const name = s.ownerName.trim().split(/\s+/)[0];
    if (this.state() === 'none') return `Nada a repassar para ${name}`;
    if (this.state() === 'partial') return `Falta repassar para ${name}`;
    return this.state() === 'paid' ? `Repassado para ${name}` : `A repassar para ${name}`;
  });
  protected readonly cents = computed(() => {
    const s = this.statement();
    if (this.state() === 'partial') return s.complement?.differenceCents ?? 0;
    return s.paidAmountCents ?? s.totalCents;
  });
  /** Repassado e ainda correndo: o que chegar até o fim continua entrando neste período. */
  protected readonly running = computed(() => {
    const { end } = this.statement().period;
    return this.today() <= end ? lateArrivals(end) : null;
  });
  /** O Pix que saiu diferente do que o período soma. */
  protected readonly difference = computed(() => {
    const s = this.statement();
    if (s.status !== 'PAID' || s.paidAmountCents == null || s.paidAmountCents === s.totalCents) return null;
    const gap = s.paidAmountCents - s.totalCents;
    return {
      title: `O Pix foi ${formatBRL(Math.abs(gap))} ${gap < 0 ? 'menor' : 'maior'} que o total`,
      detail: `O período soma ${formatBRL(s.totalCents)} e o repasse diz ${formatBRL(s.paidAmountCents)}.`,
    };
  });
  protected readonly line = computed(() => {
    const s = this.statement();
    if (s.settledLater) return 'Os itens deste período entraram em um repasse posterior.';
    switch (this.state()) {
      case 'paid':
        return `Pix em ${pixDaysText(s)}\nMarcado ${s.markedByName ? 'por ' + s.markedByName : 'pela equipe'}`;
      case 'ready':
        return this.readOnly()
          ? READER_READY
          : 'O período fechou. Faça o Pix pelo seu banco e marque como repassado.';
      case 'none':
        return nothingDueLine(s);
      case 'partial':
        return (
          `Pago ${formatBRL(s.paidAmountCents ?? s.totalCents)}, com Pix em ${pixDaysText(s)}.\n` +
          (this.readOnly() ? READER_PARTIAL : 'O resto chegou depois do repasse.')
        );
      case 'early':
        return this.readOnly() ? READER_OPEN : `Você já pode marcar como repassado. ${lateArrivals(s.period.end)}`;
      default: {
        if (this.readOnly()) return READER_OPEN;
        const word = periodWord(s.period);
        if (s.complement !== undefined) return `${READER_OPEN} Quando entrar um aluguel, você já pode marcar.`;
        const subject = word.includes('/') ? 'O período' : word[0].toUpperCase() + word.slice(1);
        return (
          `${subject} ainda está aberto e o valor pode mudar. ` +
          `A partir de ${fullDate(addDays(s.period.end, 1))} você marca como repassado.`
        );
      }
    }
  });
}

/** Sem aluguel e sem saldo, e não liquidado depois: o caminho é mudar as datas. */
export function nothingReceived(s: PeriodStatement): boolean {
  return s.status === 'NOT_RECEIVED' && !s.settledLater && s.totalCents === 0;
}
