import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';

import {
  SegmentedToggle,
  type SegmentedToggleOption,
} from '../../../components/segmented-toggle/segmented-toggle';
import type { BillingCycle } from '../../../types/billing.types';
import { PLAN_CAPACITY } from '../../../utils/plan-limits';
import type { PlanColumn } from '../plan-grid';
import type { StageMoney } from './stage-view';

const CYCLES: readonly SegmentedToggleOption<BillingCycle>[] = [
  { value: 'MONTHLY', label: 'Mensal' },
  { value: 'YEARLY', label: 'Anual' },
];
/** O único plano grátis que ainda age: a volta de quem encerrou ou atrasou. */
const BACK_TO_FREE: ReadonlySet<string> = new Set(['Voltar ao gratuito', 'Processando…']);

interface PlanCard {
  readonly col: PlanColumn;
  readonly price: StageMoney | null;
  readonly cars: string;
  /** O preço do ano por mês, ou o valor depois do desconto de indicação. */
  readonly extra: string | null;
  readonly cta: string;
}

/**
 * Os planos na própria página (prancha AssinaturaTela), com as MESMAS colunas da grade
 * (`planColumns`): preço, estado e o que o botão faz são decididos pela página.
 */
@Component({
  selector: 'app-billing-plans',
  imports: [SegmentedToggle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './billing-plans.html',
  styleUrl: './billing-plans.css',
})
export class BillingPlans {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly columns = input.required<readonly PlanColumn[]>();
  readonly cycle = input.required<BillingCycle>();
  readonly heading = input<string | null>('Planos');
  readonly note = input.required<string>();
  /** Quanto o anual economiza, em %. */
  readonly savings = input(0);
  readonly cycleChange = output<BillingCycle>();
  readonly choose = output<PlanColumn>();

  private readonly title = viewChild<ElementRef<HTMLElement>>('title');
  protected readonly cycles = CYCLES;

  protected readonly cards = computed(() =>
    this.columns()
      .filter((col) => col.tier !== 'TRIAL')
      .map((col) => cardOf(col)),
  );
  protected readonly free = computed(
    () =>
      this.columns().find((col) => col.tier === 'TRIAL' && BACK_TO_FREE.has(col.ctaLabel)) ?? null,
  );
  protected readonly foot = computed(() => {
    const pct = this.savings();
    return pct > 0 && this.cycle() === 'MONTHLY'
      ? `${this.note()} No anual, você economiza ${pct}%.`
      : this.note();
  });

  /** "Mudar de plano" do topo: traz os planos para a tela e o foco para o título deles. */
  show(): void {
    const reduce =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.title()?.nativeElement.focus({ preventScroll: true });
    this.host.nativeElement.scrollIntoView?.({
      behavior: reduce ? 'auto' : 'smooth',
      block: 'start',
    });
  }
}

function cardOf(col: PlanColumn): PlanCard {
  const [reais, cents = '00'] = col.price.split(',');
  const limit = PLAN_CAPACITY[col.tier].vehicles;
  const per = col.per === '/ano' ? 'por ano' : 'por mês';
  return {
    col,
    price: col.per ? { reais, cents } : null,
    cars: col.contact
      ? `mais de ${PLAN_CAPACITY.SCALE.vehicles} carros`
      : col.per
        ? `${per}, até ${limit} carros`
        : `até ${limit} carros`,
    extra: !col.contact && (col.was || col.per === '/ano') ? col.sub : null,
    cta: col.current ? 'Seu plano' : shortCta(col),
  };
}

/** O nome já está no cartão: "Subir para Scale" e "Mudar para Starter" viram "Mudar". */
function shortCta(col: PlanColumn): string {
  if (/^(Subir|Mudar) para /.test(col.ctaLabel)) return 'Mudar';
  return col.ctaLabel.startsWith('Assinar ') ? 'Assinar' : col.ctaLabel;
}
