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
import { ListChevron, ListRow } from '../../../components/core/list-group/list-group';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { ApiErrorService } from '../../../services/api-error.service';
import { BillingService } from '../../../services/billing.service';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { SessionService } from '../../../services/session.service';
import { BillingSummary } from '../../../types/billing.types';
import { FineLookupUsage } from '../../../types/fine-lookup.types';
import { chargeTotal } from '../../billing/billing-charges';
import { ChargeLineRows, ChargeTotalLine } from '../../billing/charge-lines/charge-lines';
import { CardSkeleton } from './card-skeleton';
import { managerFinesText, spendMonth, spendRows, usageLine } from './dashboard-spend-card-copy';

/**
 * "Você paga ao MyCarsHub" (FEAT-0654, canvas "Multas e Assinatura", linha "Gastos do mês
 * (14/12)"). O dono vê as linhas e o total da Assinatura e o gasto do Buscar agora; o gerente
 * vê só quantas multas a busca achou no mês, sem valor nenhum. Filho do painel: o
 * `dashboard-home` passou do gate de tamanho e só leva a tag.
 */
@Component({
  selector: 'app-dashboard-spend-card',
  imports: [
    RouterLink,
    ListRow,
    ListChevron,
    StatusChip,
    ChargeLineRows,
    ChargeTotalLine,
    CardSkeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  templateUrl: './dashboard-spend-card.html',
})
export class DashboardSpendCard implements OnInit {
  private readonly billing = inject(BillingService);
  private readonly fineLookup = inject(FineLookupService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly role = inject(SessionService).getCompanyRoleFromToken();

  /** OWNER vê o cartão inteiro; MANAGER só a contagem; outro papel não vê nada. */
  protected readonly isOwner = this.role === 'OWNER';
  protected readonly isManager = this.role === 'MANAGER';

  private readonly summary = signal<BillingSummary | null>(null);
  protected readonly summaryFailed = signal(false);
  private readonly summaryLoaded = signal(false);
  private readonly usage = signal<FineLookupUsage | null>(null);
  private readonly usageLoaded = signal(false);

  /** Esperando o que o cartão precisa: o esqueleto do painel no lugar, sem o cartão pular. */
  protected readonly loading = computed(() => {
    if (this.isOwner) return !this.summaryLoaded() || !this.usageLoaded();
    return this.isManager && !this.usageLoaded();
  });

  protected readonly month = computed(() => spendMonth(this.usage(), new Date()));
  protected readonly rows = computed(() => spendRows(this.summary()));
  protected readonly total = computed(() => chargeTotal(this.summary()));
  protected readonly use = computed(() => {
    const u = this.usage();
    return u ? usageLine(u) : null;
  });
  protected readonly managerText = computed(() => {
    const u = this.usage();
    return u ? managerFinesText(u.newFines) : null;
  });
  /** Dono: aparece com linhas, com o uso da busca, ou para dizer que a leitura falhou. */
  protected readonly showOwner = computed(
    () =>
      this.isOwner &&
      this.summaryLoaded() &&
      (this.summaryFailed() || this.rows().length > 0 || this.use() != null),
  );

  ngOnInit(): void {
    if (!this.isOwner && !this.isManager) return;
    this.fineLookup
      .usage()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (u) => {
          this.usage.set(u ?? null);
          this.usageLoaded.set(true);
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.usageLoaded.set(true);
        },
      });
    if (!this.isOwner) return;
    this.billing
      .loadSummary()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (sum) => {
          this.summary.set(sum);
          this.summaryLoaded.set(true);
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.summaryFailed.set(true);
          this.summaryLoaded.set(true);
        },
      });
  }
}
