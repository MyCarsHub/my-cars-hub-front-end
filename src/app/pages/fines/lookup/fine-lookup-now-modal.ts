import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import type { FineLookupUsage } from '../../../types/fine-lookup.types';
import { FineLookupBatchConfirmSheet } from './fine-lookup-batch-confirm-sheet';
import { PickedCar } from './fine-lookup-batch-plan';
import { FineLookupBatchProgressSheet } from './fine-lookup-batch-progress-sheet';
import { FineLookupCarPickerSheet } from './fine-lookup-car-picker-sheet';
import { LookupStepChrome } from './fine-lookup-now-step';

export type LookupNowStep = 'pick' | 'confirm' | 'progress';

const STEP_NUMBER: Record<LookupNowStep, number> = { pick: 1, confirm: 2, progress: 3 };

/** Qual passo estava na tela quando o modal fechou, e se é para abrir "Configurar" no limite. */
export interface LookupNowClosed {
  readonly step: LookupNowStep;
  readonly raiseLimit: boolean;
}

/**
 * "Buscar agora" da frota num modal só, em três passos (canvas "Multas: redesenho (15/12)",
 * `MultRedBuscarAgora`): escolher os carros, confirmar o custo, acompanhar até o fim. Os passos
 * trocam dentro da MESMA folha (`app-bottom-sheet`: sobe de baixo no celular, diálogo a partir
 * de 1024 px), sem abrir outra por cima. Cada passo é o componente de antes, sem a folha própria;
 * a lógica (seleção, plano do lote, `FineLookupBatchRunner`) não mudou de lugar.
 */
@Component({
  selector: 'app-fine-lookup-now-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    BottomSheet,
    FineLookupCarPickerSheet,
    FineLookupBatchConfirmSheet,
    FineLookupBatchProgressSheet,
  ],
  template: `
    <app-bottom-sheet
      #sheetRef
      size="lg"
      [title]="chrome().title"
      [subtitle]="chrome().subtitle"
      [busy]="chrome().busy"
      (closed)="closed.emit({ step: step(), raiseLimit: raiseRequested })"
    >
      <p class="m-0 -mt-2 mb-3 text-[13px] font-semibold text-fg-subtle" data-now-step-label>
        {{ stepLabel() }}
      </p>
      @switch (step()) {
        @case ('pick') {
          <app-fine-lookup-car-picker-sheet
            [missingIds]="missingIds()"
            [priceCents]="usage().manualUnitPriceCents"
            [platformPaid]="platformPaid()"
            [blocked]="blocked()"
            [preselected]="preselected()"
            (chrome)="chrome.set($event)"
            (picked)="onPicked($event)"
          />
        }
        @case ('confirm') {
          <app-fine-lookup-batch-confirm-sheet
            [cars]="cars()"
            [usage]="usage()"
            [isOwner]="isOwner()"
            [platformPaid]="platformPaid()"
            (chrome)="chrome.set($event)"
            (started)="go('progress')"
            (back)="onBack()"
            (blocked)="onBlocked($event)"
            (raiseLimit)="onRaise()"
            (closeRequested)="sheetRef.requestClose()"
          />
        }
        @case ('progress') {
          <app-fine-lookup-batch-progress-sheet
            (chrome)="chrome.set($event)"
            (closeRequested)="sheetRef.requestClose(true)"
          />
        }
      }
      <div sheetFooter>
        @if (chrome().footer; as footer) {
          <ng-container [ngTemplateOutlet]="footer" />
        }
      </div>
    </app-bottom-sheet>
  `,
})
export class FineLookupNowModal implements OnInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly usage = input.required<FineLookupUsage>();
  readonly missingIds = input<readonly string[] | null>(null);
  readonly isOwner = input(false);
  readonly platformPaid = input(false);
  /** Com um lote em andamento o modal abre direto no progresso. */
  readonly start = input<LookupNowStep>('pick');

  readonly closed = output<LookupNowClosed>();

  private readonly sheet = viewChild.required<BottomSheet>('sheetRef');

  protected readonly step = signal<LookupNowStep>('pick');
  protected readonly chrome = signal<LookupStepChrome>({ title: 'Buscar multas agora', subtitle: null, footer: null, busy: false });
  /** Os carros escolhidos: a confirmação abre com eles. */
  protected readonly cars = signal<readonly PickedCar[]>([]);
  /** Carros que o servidor recusou no último envio (id → código): voltam apagados na escolha. */
  protected readonly blocked = signal<ReadonlyMap<string, string>>(new Map());
  /** Ids marcados ao voltar para a escolha. */
  protected readonly preselected = signal<readonly string[]>([]);
  protected raiseRequested = false;

  protected readonly stepLabel = computed(() => `Passo ${STEP_NUMBER[this.step()]} de 3`);

  ngOnInit(): void {
    this.step.set(this.start());
  }

  protected onPicked(cars: readonly PickedCar[]): void {
    this.cars.set(cars);
    this.go('confirm');
  }

  /** "Voltar e mudar os carros": a escolha volta com os mesmos marcados. */
  protected onBack(): void {
    this.blocked.set(new Map());
    this.preselected.set(this.cars().map((c) => c.id));
    this.go('pick');
  }

  /** O servidor recusou alguns carros: a escolha volta com eles apagados e o resto marcado. */
  protected onBlocked(vehicles: ReadonlyMap<string, string>): void {
    this.blocked.set(vehicles);
    this.preselected.set(this.cars().filter((c) => !vehicles.has(c.id)).map((c) => c.id));
    this.go('pick');
  }

  /** "Aumentar o limite": fecha e o cartão abre a configuração no limite. */
  protected onRaise(): void {
    this.raiseRequested = true;
    this.sheet().requestClose(true);
  }

  /** Troca o passo e põe o foco nele (o de antes saiu da tela). */
  protected go(step: LookupNowStep): void {
    this.step.set(step);
    afterNextRender(
      () => {
        // Os passos 2 e 3 têm as ações no rodapé da folha: o foco vai para o painel
        // (`tabindex="-1"`), senão cairia no body. No passo 1, para a busca.
        const panel = this.host.nativeElement.querySelector<HTMLElement>(`[data-lookup-step="${step}"]`);
        const target =
          step === 'pick'
            ? panel?.querySelector<HTMLElement>('input:not([disabled]), button:not([disabled])')
            : null;
        (target ?? panel)?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }
}
