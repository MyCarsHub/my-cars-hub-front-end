import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { CHOICE_SCROLL } from '../../../components/core/selection-marker/selection-marker';
import { NotificationBellStore } from '../../../components/notification-bell/notification-bell.store';
import { AccessService } from '../../../services/access.service';
import { ChargesDueService } from '../../../services/charges-due.service';
import { UiNext } from '../../../services/ui-next.service';
import { DashboardSummaryDto, formatBRL } from '../../../types/dashboard.types';
import { rentalsIn } from '../../../utils/charges-due';
import { injectTurnOnInvite } from '../../fines/lookup/lookup-turn-on-invite';
import { AlertChip } from './alert-chip';
import { FailedChargeNotices } from './failed-charge-notices';

/** The alerts of the Dashboard: each one opens its screen. New look: ONE row that slides sideways. */
@Component({
    selector: 'app-dashboard-alerts',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertChip, FailedChargeNotices, NgTemplateOutlet],
    templateUrl: './dashboard-alerts.html',
})
export class DashboardAlerts implements OnInit {
    readonly summary = input.required<DashboardSummaryDto | null>();
    readonly isOperator = input.required<boolean>();
    /** Still reading: the new look holds the row's place, so it does not push the cards when it comes. */
    readonly pending = input(false);

    private readonly router = inject(Router);
    private readonly bell = inject(NotificationBellStore);
    private readonly doc = inject(DOCUMENT);
    protected readonly next = inject(UiNext).on;
    /** O dono pode ligar a busca automática de multas e ela está desligada. */
    protected readonly invited = injectTurnOnInvite();
    protected readonly rowLook = computed(() =>
        this.next()
            ? CHOICE_SCROLL + ' [&>app-alert-chip]:shrink-0 [&>app-alert-chip]:max-w-none flex-nowrap! lg:flex-wrap! -mx-4 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0 py-0.5 -my-0.5'
            : '',
    );

    private readonly access = inject(AccessService);
    private readonly charges = inject(ChargesDueService);
    private readonly life = inject(DestroyRef);
    /** Money of the rentals, for whoever sees it: also the finance person of the team, who is no operator. */
    protected readonly seesDue = computed(() => this.access.canSee('CHARGES', 'RENTALS'));
    /** How many rentals have something due today (FEAT-0935). No answer = no chip, and the row stays. */
    protected readonly dueToday = signal(0);

    ngOnInit(): void {
        if (!this.next() || !this.seesDue()) return;
        this.charges.read('dueToday').pipe(takeUntilDestroyed(this.life)).subscribe({
            next: ({ dueToday }) => this.dueToday.set(rentalsIn(dueToday)),
            error: () => this.dueToday.set(0),
        });
    }

    protected readonly showAlerts = computed(() => {
      const a = this.summary()?.alerts;
      if (!a) return false;
      if (this.seesDue() && (this.dueToday() > 0 || (a.overdueCharges?.count ?? 0) > 0)) return true;
      /**
       * FEAT-0146 — para quem não é operador, TODO chip desta faixa leva a uma
       * rota de `roleGuard`, então a faixa inteira sai. Deixá-la abrir
       * renderizaria uma seção VAZIA na tela — um buraco no lugar de um alerta.
       *
       * DÍVIDA TÉCNICA, NÃO REGRA DE PRODUTO (FEAT-0108, 2026-09-25).
       *
       * O dono decidiu o contrário do que este código faz: o motorista DEVE
       * ver os alertas de CNH e dos documentos DELE. O que impede é o backend,
       * não o produto — `DocumentAlertService.listDocumentAlerts` recorta só
       * por EMPRESA (`requireTenant()` → `findDocumentAlerts(companyId, …)`) e
       * não tem recorte por motorista. Abrir `/alertas` ao DRIVER hoje faria
       * cada motorista ver a CNH de todos os outros e o CRLV de toda a frota:
       * vazamento de tenant, não lacuna de escopo.
       *
       * Abrir a rota NÃO é recortar o dado. O FEAT-0178 é o nó que dá escopo
       * por motorista ao endpoint de alertas; ele remove esta trava, o
       * `isOperator()` do chip em `dashboard-alerts.html` e o `roleGuard` de
       * `/alertas`. Até ele existir, esconder é o comportamento correto.
       */
      if (!this.isOperator()) return false;
      return (
          this.invited() ||
          a.openFines.count > 0 ||
          a.openMaintenances.count > 0 ||
          a.expiringCnh30d.count > 0 ||
          a.expiringLicensing30d.count > 0 ||
          a.reservedRentals.count > 0 ||
          // Campos aditivos: `?.` protege contra um backend mais antigo que
          // ainda não os envia — o dashboard inteiro não pode quebrar por isso.
          (a.overdueCharges?.count ?? 0) > 0 ||
          (a.failedCharges?.count ?? 0) > 0 ||
          (a.docsExpiring7d?.count ?? 0) > 0 ||
          (a.expiringInsurance30d?.count ?? 0) > 0 ||
          (a.ipva?.count ?? 0) > 0
      );
  });

    /** V118 — o chip das cobranças não criadas leva ao painel com a frase e o "Gerar de novo". */
    protected scrollToFailedNotices(): void {
        this.doc.getElementById('cobrancas-paradas')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    protected onAlertClick(target: string): void {
        this.router.navigateByUrl(target);
    }

    /** Documentos a vencer: os vencimentos moram na aba Vencimentos do sino (menu novo). */
    protected openDueAlerts(): void {
        this.bell.openOn('vencimentos');
    }

    protected overdueLabel(count: number): string {
        return count === 1 ? 'cobrança vencida' : 'cobranças vencidas';
    }

    protected format(cents: number | null | undefined): string {
        return formatBRL(cents);
    }
}
