import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { KpiCard } from '../../components/kpi-card/kpi-card';
import { formatBRL } from '../../types/dashboard.types';
import { OwnerPayoutSummary } from '../../types/owner.types';
import { PayoutFilter, carCountLabel } from '../../utils/owners-view';

/**
 * Os quatro números do mês (canvas "Página única", 14/12), no molde de Membros: 2x2 no
 * celular, 4x1 a partir de lg, com o `KpiCard` do Dashboard. São da empresa inteira (a busca
 * e o filtro não os mudam), e tocar num cartão filtra a lista pela situação dele.
 */
@Component({
  selector: 'app-owners-kpis',
  imports: [KpiCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <section
      class="grid gap-3 grid-cols-2 lg:grid-cols-4"
      [attr.aria-label]="'Resumo dos repasses de ' + monthLower()"
      [attr.aria-busy]="loading() ? 'true' : null"
    >
      <div
        app-kpi-card
        data-kpi="pending"
        variant="primary"
        label="Falta repassar"
        [pressable]="true"
        [loading]="loading()"
        [value]="pendingValue()"
        [detail]="pendingDetail()"
        [ariaLabel]="'Falta repassar: ' + pendingValue() + '. Mostrar só quem falta repassar'"
        (pressed)="picked.emit('PENDING')"
      ></div>
      <div
        app-kpi-card
        data-kpi="paid"
        variant="emerald-dark"
        label="Já repassado"
        [pressable]="true"
        [loading]="loading()"
        [value]="paidValue()"
        [detail]="'para ' + (summary()?.paidCount ?? 0)"
        [ariaLabel]="'Já repassado: ' + paidValue() + '. Mostrar só os repassados'"
        (pressed)="picked.emit('PAID')"
      ></div>
      <div
        app-kpi-card
        data-kpi="owners"
        variant="emerald"
        label="Proprietários"
        [pressable]="true"
        [loading]="loading()"
        [value]="summary()?.ownerCount ?? ownerCount()"
        [detail]="carsDetail()"
        [ariaLabel]="'Proprietários: ' + (summary()?.ownerCount ?? ownerCount()) + '. Mostrar todos'"
        (pressed)="picked.emit('ALL')"
      ></div>
      <div
        app-kpi-card
        data-kpi="incomplete"
        variant="white"
        label="Cadastro incompleto"
        [wrapLabel]="true"
        [pressable]="true"
        [loading]="loading()"
        [value]="incomplete()"
        detail="para completar"
        [ariaLabel]="'Cadastro incompleto: ' + incomplete() + '. Mostrar só os cadastros incompletos'"
        (pressed)="picked.emit('INCOMPLETE')"
      ></div>
    </section>
  `,
})
export class OwnersKpis {
  readonly loading = input(false);
  /** O mês escolhido; `null` enquanto carrega. */
  readonly summary = input<OwnerPayoutSummary | null>(null);
  readonly monthLower = input.required<string>();
  /** Da lista de proprietários (não muda com o mês). */
  readonly ownerCount = input.required<number>();
  readonly carCount = input.required<number>();
  readonly incomplete = input.required<number>();
  readonly picked = output<PayoutFilter>();

  protected readonly pendingValue = computed(() => formatBRL(this.summary()?.toPayCents ?? this.summary()?.pendingCents ?? 0));
  protected readonly paidValue = computed(() => formatBRL(this.summary()?.paidAmountCents ?? this.summary()?.paidCents ?? 0));
  protected readonly pendingDetail = computed(() => {
    const n = this.summary()?.toPayCount ?? this.summary()?.pendingCount ?? 0;
    return n === 1 ? 'para 1 proprietário' : `para ${n} proprietários`;
  });
  protected readonly carsDetail = computed(() =>
    carCountLabel(this.carCount()).replace('Nenhum carro', '0 carros'),
  );
}
