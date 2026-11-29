import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';

export type WeekState = 'sent' | 'paid' | 'late' | 'future';

/** Valor semanal do aluguel de exemplo (o mesmo das capturas da empresa Teste). */
export const WEEK_PRICE = 650;
export const WEEK_COUNT = 8;

const BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
});

export function formatBrl(value: number): string {
  // O Intl usa espaço inseparável entre "R$" e o número; a página usa espaço comum.
  return BRL.format(value).replace(/\s/g, ' ');
}

function initialWeeks(): WeekState[] {
  return Array.from({ length: WEEK_COUNT }, (_, i) => (i === 0 ? 'sent' : 'future'));
}

/**
 * Uma cobrança por semana, de brincadeira: o visitante diz se o motorista pagou ou
 * atrasou e vê o aluguel andar. É o que o produto faz — a cobrança sai pela conta Asaas
 * da locadora, o Pix marca como paga, a vencida fica em atraso — sem nada de servidor.
 */
@Component({
  selector: 'app-landing-week',
  templateUrl: './landing-week.component.html',
  styleUrl: './landing-week.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class LandingWeekComponent {
  protected readonly weeks = signal<WeekState[]>(initialWeeks());
  protected readonly announcement = signal('');

  protected readonly current = computed(() => this.weeks().indexOf('sent'));
  protected readonly done = computed(() => this.current() === -1);
  protected readonly received = computed(
    () => this.weeks().filter((w) => w === 'paid').length * WEEK_PRICE,
  );
  protected readonly overdue = computed(
    () => this.weeks().filter((w) => w === 'late').length * WEEK_PRICE,
  );
  protected readonly hasLate = computed(() => this.overdue() > 0);

  protected readonly receivedLabel = computed(() => formatBrl(this.received()));
  protected readonly overdueLabel = computed(() => formatBrl(this.overdue()));
  protected readonly priceLabel = formatBrl(WEEK_PRICE);

  protected answer(state: 'paid' | 'late'): void {
    const i = this.current();
    if (i === -1) return;
    this.weeks.update((ws) =>
      ws.map((w, j) => (j === i ? state : j === i + 1 ? 'sent' : w)),
    );
    this.announcement.set(
      state === 'paid'
        ? `Semana ${i + 1} paga. Recebido: ${this.receivedLabel()}.`
        : `Semana ${i + 1} em atraso. Em atraso: ${this.overdueLabel()}.`,
    );
  }

  /** O Pix da semana atrasada caiu: ela vira paga sozinha. */
  protected receiveLate(index: number): void {
    if (this.weeks()[index] !== 'late') return;
    this.weeks.update((ws) => ws.map((w, j) => (j === index ? 'paid' : w)));
    this.announcement.set(`Pix da semana ${index + 1} recebido. Recebido: ${this.receivedLabel()}.`);
  }

  protected restart(): void {
    this.weeks.set(initialWeeks());
    this.announcement.set('Aluguel recomeçado na semana 1.');
  }

  protected stateLabel(state: WeekState): string {
    switch (state) {
      case 'paid':
        return 'Paga';
      case 'late':
        return 'Atrasada';
      case 'sent':
        return 'Enviada';
      default:
        return '';
    }
  }
}
