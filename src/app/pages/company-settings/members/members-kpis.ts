import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { KpiCard } from '../../../components/kpi-card/kpi-card';
import {
  ListKpiCards,
  type ListKpis,
  partsOf,
} from '../../../components/lists/list-kpis/list-kpis';
import { UiNext } from '../../../services/ui-next.service';

/**
 * The four numbers of the page. They describe the WHOLE company: the list's search and filters
 * never change them. In the new look they are the four cards of every list (`app-list-kpis`), the
 * same as in the Atividade tab; in the look of before, the Dashboard's strip (2x2 on phones, 4x1 on
 * lg): Total orange, Gestão dark green, Motoristas green and Convites pendentes white.
 */
@Component({
  selector: 'app-members-kpis',
  imports: [KpiCard, ListKpiCards],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (next()) {
      <app-list-kpis ariaLabel="Resumo da equipe" [cards]="cards()" [loading]="loading()" />
    } @else {
      <section
        class="grid gap-3 grid-cols-2 lg:grid-cols-4"
        aria-label="Resumo da equipe"
        [attr.aria-busy]="loading() ? 'true' : null"
      >
        <div
          app-kpi-card
          data-kpi="total"
          variant="primary"
          label="Total"
          [loading]="loading()"
          [value]="total()"
          detail="com acesso à empresa"
        ></div>
        <div
          app-kpi-card
          data-kpi="management"
          variant="emerald-dark"
          label="Gestão"
          [loading]="loading()"
          [value]="management()"
          [detail]="team() ? 'dono, gerenciadores e equipe' : 'dono e gerenciadores'"
        ></div>
        <div
          app-kpi-card
          data-kpi="drivers"
          variant="emerald"
          label="Motoristas"
          [loading]="loading()"
          [value]="drivers()"
          detail="com acesso pelo celular"
        ></div>
        <div
          app-kpi-card
          data-kpi="pending"
          variant="white"
          label="Convites pendentes"
          [loading]="loading()"
          [value]="pending() ?? '–'"
          [detail]="pendingDetail()"
        ></div>
      </section>
    }
  `,
})
export class MembersKpis {
  readonly loading = input(false);
  readonly total = input.required<number>();
  readonly management = input.required<number>();
  /** The people of the team are in `management` too. */
  readonly team = input(false);
  readonly drivers = input.required<number>();
  /** `null` while the invites have not loaded. */
  readonly pending = input<number | null>(null);
  /** Expired invites waiting to be resent. */
  readonly expired = input(0);

  protected readonly next = inject(UiNext).on;

  protected readonly pendingDetail = computed(() => {
    const n = this.expired();
    if (n === 0) return 'aguardando aceite';
    return n === 1 ? '1 expirado para reenviar' : n + ' expirados para reenviar';
  });

  /** The rings are shares of the total. An invite is not a person of the company yet: no ring. */
  protected readonly cards = computed<ListKpis>(() => {
    const share = (value: number) => ({
      value,
      parts: partsOf(value || null, this.total()),
      drawing: 'ring' as const,
    });
    return [
      {
        key: 'total',
        label: 'Total',
        icon: 'users',
        value: this.total(),
        detail: 'Com acesso à empresa',
      },
      {
        key: 'management',
        label: 'Gestão',
        icon: 'owner',
        ...share(this.management()),
        detail: this.team() ? 'Dono, gerenciadores e equipe' : 'Dono e gerenciadores',
      },
      {
        key: 'drivers',
        label: 'Motoristas',
        icon: 'user',
        ...share(this.drivers()),
        detail: 'Com acesso pelo celular',
      },
      {
        key: 'pending',
        label: 'Convites',
        icon: 'mail',
        value: this.pending(),
        // The number counts the pending only: "Mais" keeps the expired from reading as part of it.
        detail: this.expired() ? 'Mais ' + this.pendingDetail() : 'Aguardando aceite',
      },
    ];
  });
}
