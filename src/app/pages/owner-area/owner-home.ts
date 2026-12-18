import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';

import { KpiCard, KpiDelta } from '../../components/kpi-card/kpi-card';
import { KpiGlyph } from '../../components/kpi-card/kpi-glyph';
import { ApiErrorService } from '../../services/api-error.service';
import { OwnerAreaService } from '../../services/owner-area.service';
import { formatBRL } from '../../types/dashboard.types';
import { OwnerCar, OwnerFine, OwnerPayoutMonth, OwnerProfile } from '../../types/owner-area.types';
import { isOpenFine } from '../../utils/owner-area-mapping';
import { monthWord } from '../../utils/owners-view';
import { carsLabel, firstName, greetingFor, payoutChip } from './owner-area-view';
import { OwnerHomeLists } from './owner-home-lists';
import { OwnerState } from './owner-state';

interface HomeData {
  profile: OwnerProfile;
  cars: OwnerCar[];
  fines: OwnerFine[];
  payout: OwnerPayoutMonth;
}

/**
 * Início: o cumprimento, os três números do dono no `app-kpi-card` de sempre (o repasse do mês
 * pintado de verde, os carros e as multas em aberto, cada um abrindo a aba dele) e as prévias
 * dos carros e das multas. Carregando, os mesmos cartões em esqueleto: a tela não pula.
 */
@Component({
  selector: 'app-owner-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [KpiCard, KpiGlyph, OwnerHomeLists, OwnerState],
  template: `
    @if (error()) {
      <app-owner-state
        kind="error"
        message="Não conseguimos abrir o seu resumo agora. Confira a conexão e tente de novo."
        (retry)="load()"
      />
    } @else {
      <section class="owner-rise pb-5 pt-2 lg:pb-7" data-owner-greeting>
        @if (data(); as d) {
          <h1 class="owner-balance text-[28px] font-bold leading-tight tracking-tight text-fg lg:text-[34px]">
            {{ greeting() }}
          </h1>
          <p class="owner-balance mt-1 text-[15px] text-fg-subtle">
            Seus carros na
            <span class="font-semibold text-fg-body" data-owner-administrator>{{ d.profile.administratorName }}</span>
          </p>
        } @else {
          <div class="owner-skeleton h-9 w-56 rounded-xl" aria-hidden="true"></div>
          <div class="owner-skeleton mt-2 h-5 w-44 rounded-lg" aria-hidden="true"></div>
        }
      </section>

      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <div
          app-kpi-card
          class="owner-rise col-span-2"
          style="--i: 1"
          data-owner-payout-card
          variant="emerald-dark"
          [label]="payoutLabel()"
          [countTo]="data()?.payout?.totalCents ?? null"
          numberFormat="brl-cents"
          [loading]="loading()"
          [delta]="payoutDelta()"
          [anchored]="true"
          link="/proprietario/repasses"
          [ariaLabel]="payoutAria()"
        >
          <span kpiIcon><app-kpi-glyph name="coin" /></span>
        </div>
        <div
          app-kpi-card
          class="owner-rise"
          style="--i: 2"
          data-owner-cars-tile
          label="Carros"
          [countTo]="data()?.cars?.length ?? null"
          numberFormat="integer"
          [loading]="loading()"
          [detail]="loading() ? null : rentedLine()"
          [anchored]="true"
          [wrapLabel]="true"
          link="/proprietario/carros"
        >
          <span kpiIcon><app-kpi-glyph name="car" /></span>
        </div>
        <div
          app-kpi-card
          class="owner-rise"
          style="--i: 3"
          data-owner-fines-tile
          label="Multas em aberto"
          [countTo]="loading() ? null : openFines().length"
          numberFormat="integer"
          [tone]="openFines().length > 0 ? 'primary' : 'default'"
          [loading]="loading()"
          [detail]="loading() ? null : openFinesLine()"
          [anchored]="true"
          [wrapLabel]="true"
          link="/proprietario/multas"
        >
          <span kpiIcon><app-kpi-glyph name="alert" /></span>
        </div>
      </div>

      @if (loading()) {
        <div class="mt-6"><app-owner-state kind="loading" /></div>
      } @else if (data(); as d) {
        <app-owner-home-lists class="mt-2" [cars]="d.cars" [openFines]="openFines()" />
        <p class="owner-rise owner-balance mt-6 text-[13px] text-fg-subtle" style="--i: 6">
          Esta área é só para consulta. Para mudar alguma coisa, fale com {{ d.profile.administratorName }}.
        </p>
      }
    }
  `,
})
export class OwnerHome implements OnInit {
  private readonly api = inject(OwnerAreaService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  protected readonly data = signal<HomeData | null>(null);
  private readonly hour = signal(new Date().getHours());

  protected readonly greeting = computed(() => {
    const name = firstName(this.data()?.profile.ownerName ?? '');
    const hello = greetingFor(this.hour());
    return name ? `${hello}, ${name}` : hello;
  });
  protected readonly monthLower = computed(() => monthWord(this.data()?.payout.month ?? ''));
  protected readonly payoutTotal = computed(() => formatBRL(this.data()?.payout.totalCents ?? 0));
  protected readonly payoutStatus = computed(() => payoutChip(this.data()?.payout.status ?? 'PENDING'));
  protected readonly payoutLabel = computed(() =>
    this.data() ? `Repasse de ${this.monthLower()}` : 'Repasse do mês',
  );
  /** O status do mês vai no chip do cartão pintado (a única cor de status aqui). */
  protected readonly payoutDelta = computed<KpiDelta | null>(() =>
    this.data() ? { chip: this.payoutStatus().label, text: 'Ver o detalhe por carro', tone: 'neutral' } : null,
  );
  protected readonly payoutAria = computed(
    () => `Repasse de ${this.monthLower()}: ${this.payoutTotal()}, ${this.payoutStatus().label}. Abrir repasses`,
  );
  protected readonly openFines = computed(() => (this.data()?.fines ?? []).filter(isOpenFine));
  protected readonly openFinesLine = computed(() => {
    const open = this.openFines();
    if (open.length === 0) return 'Nada pendente';
    return formatBRL(open.reduce((sum, f) => sum + f.amountCents, 0));
  });
  protected readonly rentedLine = computed(() => {
    const cars = this.data()?.cars ?? [];
    const rented = cars.filter((c) => c.rental !== null).length;
    if (cars.length === 0) return 'Nenhum ainda';
    return rented === 0 ? 'Nenhum alugado agora' : `${carsLabel(rented)} alugado${rented === 1 ? '' : 's'} agora`;
  });

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(false);
    forkJoin({
      profile: this.api.profile(),
      cars: this.api.vehicles(),
      fines: this.api.fines(),
      payout: this.api.payouts(),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (d) => {
          this.data.set(d);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          // A tela mostra o próprio erro: o toast genérico seria o mesmo recado duas vezes.
          this.apiErrors.claim(err);
          this.loading.set(false);
          this.error.set(true);
        },
      });
  }
}
