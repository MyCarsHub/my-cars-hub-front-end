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
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';

import { StatusChip } from '../../components/core/status-chip/status-chip';
import { ApiErrorService } from '../../services/api-error.service';
import { OwnerAreaService } from '../../services/owner-area.service';
import { formatBRL } from '../../types/dashboard.types';
import { OwnerCar, OwnerFine, OwnerPayoutMonth, OwnerProfile } from '../../types/owner-area.types';
import { isOpenFine } from '../../utils/owner-area-mapping';
import { monthWord } from '../../utils/owners-view';
import { carsLabel, firstName, greetingFor, payoutChip } from './owner-area-view';
import { OwnerState } from './owner-state';

interface HomeData {
  profile: OwnerProfile;
  cars: OwnerCar[];
  fines: OwnerFine[];
  payout: OwnerPayoutMonth;
}

/** Início: quem administra, quantos carros, o repasse do mês (verde) e as multas em aberto. */
@Component({
  selector: 'app-owner-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, StatusChip, OwnerState],
  template: `
    @if (loading()) {
      <div class="pt-2">
        <div class="owner-skeleton mb-6 h-9 w-56 rounded-xl" aria-hidden="true"></div>
        <app-owner-state kind="loading" />
      </div>
    } @else if (error()) {
      <app-owner-state
        kind="error"
        message="Não conseguimos abrir o seu resumo agora. Confira a conexão e tente de novo."
        (retry)="load()"
      />
    } @else if (data(); as d) {
      <section class="owner-rise pb-6 pt-2 lg:pb-8" data-owner-greeting>
        <h1 class="owner-balance text-[28px] font-bold leading-tight tracking-tight text-fg lg:text-[34px]">
          {{ greeting() }}
        </h1>
        <p class="owner-balance mt-1 text-[15px] text-fg-subtle">
          Seus carros são administrados por
          <span class="font-medium text-fg-body" data-owner-administrator>{{ d.profile.administratorName }}</span>.
        </p>
      </section>

      <div class="grid gap-3 lg:grid-cols-3 lg:gap-4">
        <a
          routerLink="/proprietario/repasses"
          class="owner-rise owner-press block rounded-3xl bg-surface p-5 lg:col-span-2 lg:p-7
                 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          style="--i: 1"
          data-owner-payout-card
          [attr.aria-label]="payoutAria()"
        >
          <div class="flex items-start justify-between gap-3">
            <p class="text-sm font-medium text-fg-muted">Repasse de {{ monthLower() }}</p>
            <app-status-chip [tone]="payoutStatus().tone" size="sm">{{ payoutStatus().label }}</app-status-chip>
          </div>
          <p
            class="owner-num mt-3 text-[40px] font-bold leading-none tracking-tight
                   text-emerald-700 dark:text-emerald-400 lg:text-[52px]"
            data-owner-payout-total
          >
            {{ payoutTotal() }}
          </p>
          <p class="mt-3 text-sm text-fg-subtle">Ver o detalhe por carro</p>
        </a>

        <div class="grid grid-cols-2 gap-3 lg:grid-cols-1 lg:gap-4">
          <a
            routerLink="/proprietario/carros"
            class="owner-rise owner-press block rounded-3xl bg-surface p-5
                   focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            style="--i: 2"
            data-owner-cars-tile
          >
            <p class="text-sm font-medium text-fg-muted">Carros</p>
            <p class="owner-num mt-2 text-[32px] font-bold leading-none text-fg">{{ d.cars.length }}</p>
            <p class="mt-2 text-[13px] text-fg-subtle">{{ rentedLine() }}</p>
          </a>
          <a
            routerLink="/proprietario/multas"
            class="owner-rise owner-press block rounded-3xl bg-surface p-5
                   focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            style="--i: 3"
            data-owner-fines-tile
          >
            <p class="text-sm font-medium text-fg-muted">Multas em aberto</p>
            <p
              class="owner-num mt-2 text-[32px] font-bold leading-none"
              [class]="openFines().length > 0 ? 'text-primary-700 dark:text-primary-400' : 'text-fg'"
            >
              {{ openFines().length }}
            </p>
            <p class="owner-num mt-2 text-[13px] text-fg-subtle">{{ openFinesLine() }}</p>
          </a>
        </div>
      </div>

      <p class="owner-rise owner-balance mt-6 text-[13px] text-fg-subtle" style="--i: 4">
        Esta área é só para consulta. Para mudar alguma coisa, fale com {{ d.profile.administratorName }}.
      </p>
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
