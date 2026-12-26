import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { KpiCard } from '../../../components/kpi-card/kpi-card';
import { KpiGlyph } from '../../../components/kpi-card/kpi-glyph';
import { Fine } from '../../../types/fine.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { FINE_SEVERITY_META } from '../../../utils/status-maps';
import { fineRights } from '../fine-rights';
import { fineAmountCaption, fineWhoPaysTile } from './fine-detail-model';
import { readerWhoTile } from './fine-reader-view';

/**
 * Os cartões do topo do detalhe (canvas MultRedDetalhe): Valor em laranja, quem paga em verde
 * (com a barra do que o motorista já pagou) e Pontos no escuro, quando há. Três colunas no
 * computador; 2×2 no celular, com o terceiro ocupando a linha toda. Entram em escada.
 * O cartão de quem paga abre a decisão (é o caminho para mudar depois de decidido).
 */
@Component({
  selector: 'app-fine-detail-tiles',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [KpiCard, KpiGlyph],
  host: { class: 'block' },
  template: `
    <section class="grid grid-cols-2 lg:grid-cols-3 gap-3" aria-label="Resumo da multa" data-fine-tiles>
      <div
        app-kpi-card
        data-kpi="amount"
        variant="primary"
        label="Valor"
        [anchored]="true"
        [stagger]="0"
        numberFormat="brl-cents"
        [countTo]="fine().amountCents"
        [detail]="amountCaption()"
      >
        <app-kpi-glyph kpiIcon name="receipt" />
      </div>
      <div
        app-kpi-card
        data-kpi="who-pays"
        [variant]="who().variant"
        [label]="who().label"
        [anchored]="true"
        [stagger]="1"
        [value]="who().value"
        [detail]="who().detail"
        [progress]="who().progress"
        [pressable]="can.decide()"
        [ariaLabel]="can.decide() ? who().label + ': ' + who().value + '. Decidir quem paga' : null"
        (pressed)="decide.emit()"
      >
        <app-kpi-glyph kpiIcon name="user" />
      </div>
      @if (fine().points !== null) {
        <div
          app-kpi-card
          data-kpi="points"
          variant="white"
          label="Pontos"
          class="col-span-2 lg:col-span-1"
          [anchored]="true"
          [stagger]="2"
          numberFormat="integer"
          [countTo]="fine().points"
          [detail]="severity()"
        >
          <app-kpi-glyph kpiIcon name="alert" />
        </div>
      }
    </section>
  `,
})
export class FineDetailTiles {
  readonly fine = input.required<Fine>();
  readonly driverName = input<string | null>(null);
  /** O cartão de quem paga foi tocado. */
  readonly decide = output<void>();

  protected readonly amountCaption = computed(() => fineAmountCaption(this.fine(), todayInBusinessTz()));
  protected readonly can = fineRights();
  protected readonly who = computed(() => {
    const [fine, driver] = [this.fine(), this.driverName()];
    return readerWhoTile(fine, driver, fineWhoPaysTile(fine, driver), this.can);
  });
  protected readonly severity = computed(() =>
    FINE_SEVERITY_META[this.fine().severity].label.toLowerCase(),
  );
}
