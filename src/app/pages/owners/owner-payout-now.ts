import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { Button } from '../../components/core/button/button';
import { DockStore } from '../../components/core/dock/dock.store';
import { Icon } from '../../components/core/icon/icon';
import type { IconName } from '../../components/core/icon/icon-set';
import { PageCard } from '../../components/core/page-card/page-card';
import { PayoutHero } from '../../components/owner-payouts/payout-hero';
import {
  PayoutMarkFlow,
  type PayoutToOpen,
} from '../../components/owner-payouts/payout-mark-flow';
import { ApiErrorService } from '../../services/api-error.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { recordRights } from '../../services/record-rights';
import { formatBRL } from '../../types/dashboard.types';
import type { PeriodStatement } from '../../types/owner-period.types';
import type { Owner, OwnerPayoutRow } from '../../types/owner.types';
import {
  feeShare,
  focusPeriod,
  heroLook,
  ownFeeLabel,
  payoutState,
  periodWord,
  readerStateLine,
  readyPeriods,
  receivedLabel,
  stateLine,
} from '../../utils/owner-payout-now';
import { ownerFrequency, statementSummary } from '../../utils/payout-periods';
import { pixDays, pixDaysText } from '../../utils/pix-days';
import { laterLine } from '../../utils/period-breakdown';

interface MainAction {
  readonly label: string;
  readonly icon: IconName;
  /** Só olhar: na barra o botão não é o laranja. */
  readonly quiet: boolean;
  run(): void;
}

/**
 * O repasse do proprietário no visual novo: quanto, por quê e o que fazer. O cartão laranja, "Como
 * chegou neste valor" e a única ação principal, que muda com o estado: ver a prestação de contas
 * enquanto o período corre, marcar quando ele fechou, abrir o documento depois de repassado. No celular
 * ela mora na barra de baixo; no computador, no cartão.
 */
@Component({
  selector: 'app-owner-payout-now',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, PageCard, PayoutHero, PayoutMarkFlow, RouterLink],
  host: { class: 'block min-w-0 space-y-stack' },
  templateUrl: './owner-payout-now.html',
})
export class OwnerPayoutNow {
  private readonly periods = inject(OwnerPayoutPeriodsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly router = inject(Router);
  private readonly dock = inject(DockStore);
  protected readonly can = recordRights('PAYOUTS');
  private readonly flow = viewChild.required(PayoutMarkFlow);

  readonly owner = input.required<Owner>();
  readonly history = input.required<readonly OwnerPayoutRow[]>();
  readonly today = input.required<string>();
  /** Repassado ou datas mudadas: a página lê o histórico de novo. */
  readonly changed = output<void>();
  /** O extrato do período em foco: é dele o valor de cada carro. */
  readonly loaded = output<PeriodStatement | null>();

  /** O período em que a pessoa mexeu continua na tela depois de marcado. */
  private readonly chosen = signal<string | null>(null);
  protected readonly statement = signal<PeriodStatement | null>(null);
  protected readonly failed = signal(false);
  /** "Tentar de novo" relê pelo mesmo caminho: mudar de período cancela a leitura. */
  private readonly attempt = signal(0);

  readonly period = computed(() =>
    focusPeriod(this.history(), this.chosen(), this.today()),
  );
  protected readonly state = computed(() => {
    const p = this.period();
    return p ? payoutState(p, this.today()) : null;
  });
  protected readonly look = computed(() => heroLook(this.state()));
  protected readonly title = computed(() => {
    const p = this.period();
    if (p && this.state() === 'partial') return `Falta repassar de ${periodWord(p)}`;
    return p ? `Repasse de ${periodWord(p)}` : 'Repasse';
  });
  /** Repassado: o valor que saiu no Pix. Enquanto o extrato não chega, o do histórico. */
  protected readonly cents = computed(() => {
    const s = this.statement();
    if (this.state() === 'partial') {
      return s?.complement?.differenceCents ?? this.period()?.differenceCents ?? 0;
    }
    return s ? (s.paidAmountCents ?? s.totalCents) : (this.period()?.paidAmountCents ?? this.period()?.totalCents ?? 0);
  });
  protected readonly line = computed(() => {
    const p = this.period();
    const state = this.state();
    if (!p || !state) return '';
    const s = this.statement();
    if (state === 'paid' && !p.paidInStart && s && pixDays(s).length > 1) return `Repassado em ${pixDaysText(s)}.`;
    return this.can.change() ? stateLine(p, state, this.owner().pixKeyMasked) : readerStateLine(p, state);
  });
  protected readonly split = computed(() => {
    const s = this.statement();
    if (!s) return null;
    return {
      share: feeShare(s),
      receivedLabel: receivedLabel(ownerFrequency(this.owner())),
      received: formatBRL(s.rentCents),
      feeLabel: ownFeeLabel(s),
      fee: formatBRL(s.feeCents),
    };
  });
  protected readonly lines = computed(() => {
    const s = this.statement();
    return s
      ? statementSummary(s).map((l) => ({
          key: l.key,
          label: l.label,
          hint: l.key === 'fee' ? (s.feeRule ?? l.hint) : l.hint,
          value: `${l.sign ? l.sign + ' ' : ''}${formatBRL(l.cents)}`,
        }))
      : [];
  });
  protected readonly total = computed(() => {
    const s = this.statement();
    if (!s) return null;
    const paid = s.paidAmountCents;
    return {
      value: formatBRL(s.totalCents),
      paid: paid !== null && paid !== s.totalCents ? formatBRL(paid) : null,
      missing: this.state() === 'partial' ? formatBRL(s.complement?.differenceCents ?? 0) : null,
      later: laterLine(s.complement?.differenceCents),
    };
  });
  /** Outro período fechado sem marca, além do que está na tela. */
  protected readonly nextReady = computed(() => {
    const now = this.period()?.key;
    const next = readyPeriods(this.history(), this.today()).find((p) => p.key !== now);
    return next ? { key: next.key, label: periodWord(next) } : null;
  });

  protected readonly main = computed<MainAction | null>(() => {
    const state = this.state();
    const acts = state === 'ready' || state === 'early' || state === 'partial';
    switch (acts && !this.can.change() ? 'open' : state) {
      case 'partial':
        return { label: 'Repassar a diferença', icon: 'check', quiet: false, run: () => this.mark() };
      case 'early':
      case 'ready':
        return {
          label: 'Marcar como repassado',
          icon: 'check',
          quiet: false,
          run: () => this.mark(),
        };
      case 'paid':
        return {
          label: 'Ver documento',
          icon: 'receipt',
          quiet: true,
          run: () => this.openStatement(),
        };
      case null:
        return null;
      default:
        return {
          label: 'Ver prestação de contas',
          icon: 'receipt',
          quiet: true,
          run: () => this.openStatement(),
        };
    }
  });
  /** Ao lado da ação de marcar ou de pagar, o caminho para o documento. */
  protected readonly linksStatement = computed(() => {
    const state = this.state();
    return state === 'paid' || (this.can.change() && state !== null && state !== 'open' && state !== 'none');
  });
  /** Dá para mudar as datas do período em foco (o repassado se corrige na prestação de contas). */
  readonly datesEditable = computed(() => !['paid', 'partial', null].includes(this.state()));
  readonly statementQuery = computed(() => {
    const p = this.period();
    return p ? { periodo: p.key } : {};
  });

  constructor() {
    effect((onCleanup) => {
      const action = this.main();
      if (!action) return;
      onCleanup(
        untracked(() =>
          this.dock.take({
            label: () => action.label,
            icon: () => action.icon,
            quiet: () => action.quiet,
            run: () => action.run(),
          }),
        ),
      );
    });
    // O histórico novo relê o extrato: marcar, mudar datas ou desde quando um carro conta.
    effect((onCleanup) => {
      const p = this.period();
      this.attempt();
      if (!p) return;
      const sub = untracked(() => this.read(p.key));
      onCleanup(() => sub.unsubscribe());
    });
  }

  private read(key: string) {
    if (this.statement()?.period.key !== key) this.show(null);
    this.failed.set(false);
    return this.periods.statement(this.owner().id, key).subscribe({
      next: (s) => this.show(s),
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        this.show(null);
        this.failed.set(true);
      },
    });
  }

  private show(s: PeriodStatement | null): void {
    this.statement.set(s);
    this.loaded.emit(s);
  }

  protected retry(): void {
    this.attempt.update((n) => n + 1);
  }

  protected focus(key: string): void {
    this.flow().cancelOpening();
    this.chosen.set(key);
  }

  private mark(): void {
    const row = this.row();
    if (row) this.flow().open(row);
  }

  /** "Mudar datas" dos 3 pontos da página. */
  changeDates(): void {
    const row = this.row();
    if (row) this.flow().changeDates(row);
  }

  private row(): PayoutToOpen | null {
    const p = this.period();
    if (!p) return null;
    const owner = this.owner();
    this.chosen.set(p.key);
    return {
      ownerId: owner.id,
      ownerName: owner.fullName,
      period: { key: p.key, frequency: ownerFrequency(owner), start: p.start, end: p.end },
      // O extrato da tela pode ter ficado velho: a folha lê de novo no toque, como nas listas.
      totalCents: null,
      pixKeyMasked: owner.pixKeyMasked,
    };
  }

  private openStatement(): void {
    void this.router.navigate(['/proprietarios', this.owner().id, 'repasse'], {
      queryParams: this.statementQuery(),
    });
  }
}
