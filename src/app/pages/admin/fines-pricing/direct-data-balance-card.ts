import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import type { ProviderBalance } from '../../../types/admin-fines-pricing.types';
import { DirectDataTopupSheet } from './direct-data-topup-sheet';
import { FinesPricingService } from './fines-pricing.service';
import { balanceCaption, brl, instantDay } from './fines-pricing-view';

/**
 * Cartão do saldo ESTIMADO da Direct Data (V199, FEAT-0680), no topo do preço da busca de multas.
 * O saldo, o gasto médio e os dias restantes vêm prontos do servidor; "Registrar recarga" só
 * aparece para quem tem `custo.gerir`.
 */
@Component({
  selector: 'app-direct-data-balance-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatusChip, DirectDataTopupSheet],
  template: `
    <section
      class="bg-surface rounded-2xl p-4 lg:p-6 flex flex-col gap-4 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:gap-6 min-w-0"
      aria-labelledby="dd-balance-title"
      data-dd-balance
      [attr.aria-busy]="loading()"
    >
      @if (loading()) {
        <div class="flex flex-col gap-3 w-full" data-dd-loading>
          <span
            class="h-4 w-1/2 rounded-lg bg-fg/5 animate-pulse motion-reduce:animate-none"
          ></span>
          <span
            class="h-8 w-2/5 rounded-lg bg-fg/5 animate-pulse motion-reduce:animate-none"
          ></span>
          <span
            class="h-3.5 w-11/12 rounded-lg bg-fg/5 animate-pulse motion-reduce:animate-none"
          ></span>
        </div>
      } @else if (error(); as message) {
        <div class="flex flex-col gap-3 items-start w-full" role="alert" data-dd-error>
          <h2 id="dd-balance-title" class="text-base font-semibold text-fg">
            Saldo da Direct Data
          </h2>
          <p class="text-sm text-fg-muted">{{ message }}</p>
          <button type="button" [class]="ghost" (click)="load()" data-dd-retry>
            Tentar de novo
          </button>
        </div>
      } @else if (balance(); as b) {
        @if (empty()) {
          <div class="flex flex-col gap-2 min-w-0" data-dd-empty>
            <h2 id="dd-balance-title" class="text-base font-semibold text-fg">
              Saldo da Direct Data
            </h2>
            <p class="text-sm text-fg-muted">
              Sem recarga ainda. Lance a primeira recarga para começar a acompanhar o saldo.
            </p>
          </div>
        } @else {
          <div class="flex flex-col gap-2 min-w-0">
            <div class="flex items-center justify-between lg:justify-start gap-3">
              <h2 id="dd-balance-title" class="text-base font-semibold text-fg">
                Saldo da Direct Data
              </h2>
              <app-status-chip [tone]="b.low ? 'orange' : 'green'" size="sm" data-dd-chip>{{
                b.low ? 'Baixo' : 'Em dia'
              }}</app-status-chip>
            </div>
            <p
              class="text-[2rem] leading-none font-bold tracking-tight tabular-nums text-fg"
              data-dd-value
            >
              {{ brl(b.balanceCents) }}
            </p>
            <p class="text-sm text-fg-muted" data-dd-caption>{{ caption() }}</p>
          </div>
          <dl class="flex flex-wrap gap-x-6 gap-y-1 text-sm text-fg-muted">
            <div class="flex gap-1">
              <dt>Recarregado</dt>
              <dd class="font-semibold text-fg tabular-nums">{{ brl(b.toppedUpCents) }}</dd>
            </div>
            <div class="flex gap-1">
              <dt>Gasto</dt>
              <dd class="font-semibold text-fg tabular-nums">{{ brl(b.spentCents) }}</dd>
            </div>
            @if (since(); as s) {
              <div class="flex gap-1">
                <dt>Acompanhando desde</dt>
                <dd class="font-semibold text-fg tabular-nums">{{ s }}</dd>
              </div>
            }
          </dl>
        }
        @if (canManage()) {
          <button type="button" [class]="ghost" (click)="sheetOpen.set(true)" data-dd-topup>
            Registrar recarga
          </button>
        }
      }
    </section>

    @if (sheetOpen()) {
      <app-direct-data-topup-sheet (closed)="sheetOpen.set(false)" (saved)="onSaved($event)" />
    }
  `,
})
export class DirectDataBalanceCard implements OnInit {
  private readonly service = inject(FinesPricingService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notify = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  /** `custo.gerir`: registrar recarga. */
  readonly canManage = input(false);

  protected readonly balance = signal<ProviderBalance | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly sheetOpen = signal(false);

  protected readonly brl = brl;
  protected readonly empty = computed(() => (this.balance()?.topups.length ?? 0) === 0);
  protected readonly caption = computed(() => {
    const b = this.balance();
    return b ? balanceCaption(b) : '';
  });
  protected readonly since = computed(() => instantDay(this.balance()?.trackingSince ?? null));

  /** Botão secundário: bloco preto, sem borda (canvas 15/12). */
  protected readonly ghost =
    'press inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-canvas text-fg text-sm font-medium ' +
    'transition-transform duration-150 motion-reduce:transition-none ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400';

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.service
      .balance()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (b) => {
          this.balance.set(b);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(
            this.apiErrors.messageFor(err, 'Não deu para carregar o saldo. Tente de novo.'),
          );
          this.loading.set(false);
        },
      });
  }

  protected onSaved(balance: ProviderBalance): void {
    this.balance.set(balance);
    this.sheetOpen.set(false);
    this.notify.success('Recarga registrada.');
  }
}
