import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { BackLink } from '../../../components/core/back-link/back-link';
import { Icon } from '../../../components/core/icon/icon';
import { ConfirmDialog } from '../../../components/core/confirm-dialog/confirm-dialog';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { DockStore } from '../../../components/core/dock/dock.store';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { CarSinceSheet } from '../../../components/owner-payouts/car-since-sheet';
import { ChangePayoutDatesSheet } from '../../../components/owner-payouts/change-payout-dates-sheet';
import { EditPayoutSheet } from '../../../components/owner-payouts/edit-payout-sheet';
import { MarkPayoutSheet } from '../../../components/owner-payouts/mark-payout-sheet';
import { PayoutLeftOut } from '../../../components/owner-payouts/payout-left-out';
import { PayoutTrail } from '../../../components/owner-payouts/payout-trail';
import { PeriodStepper } from '../../../components/owner-payouts/period-stepper';
import { ReimbursementItem } from '../../../components/owner-payouts/reimbursement-list';
import {
  EditableReimbursement,
  ReimbursementSheet,
  ReimbursementVehicleOption,
} from '../../../components/owner-payouts/reimbursement-sheet';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import { OwnerPayoutPeriodsService } from '../../../services/owner-payout-periods.service';
import { OwnerReimbursementsService } from '../../../services/owner-reimbursements.service';
import { isAnswerLost } from '../../../services/record-write';
import { recordRights } from '../../../services/record-rights';
import { UiNext } from '../../../services/ui-next.service';
import { VehiclePictures } from '../../../services/vehicle-pictures';
import { SessionService } from '../../../services/session.service';
import { PeriodOwnerRow, PeriodStatement } from '../../../types/owner-period.types';
import { isImageUrl } from '../../../utils/open-signed-url';
import { formatPlate } from '../../../utils/display-format';
import { todayInBusinessTz } from '../../../utils/business-clock';
import {
  dayMonth,
  addDays,
  canMarkPeriod,
  periodRange,
  rentWeekLabel,
  statementFileName,
  withPeriod,
} from '../../../utils/payout-periods';
import { pixDays, pixDaysText } from '../../../utils/pix-days';
import { heroLook, lateArrivals, periodChip, statementState } from '../../../utils/owner-payout-now';
import { cannotMark, payoutTitle } from '../../../utils/payout-edit-view';
import { breakdownChip } from '../../../utils/period-breakdown';
import { StatementCarSection } from './statement-car';
import { StatementComplement } from './statement-complement';
import { StatementEdit } from './statement-edit';
import { StatementEmail } from './statement-email';
import { StatementHero, nothingReceived } from './statement-hero';
import { StatementSide } from './statement-side';
import { ReceiptView, StatementSummary } from './statement-summary';

/** Até um ano de semanas para trás no seletor (o máximo do back). */
const HISTORY_LIMIT = 52;
/** `yyyy-MM` ou `yyyy-MM-dd`. Outro texto em `?periodo=` não vai para o endereço da API. */
const PERIOD_KEY = /^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/;

const UNDO_LOST =
  'Não recebemos a confirmação. O repasse pode ter sido desfeito: confira antes de tentar de novo.';

type SheetState =
  | { kind: 'new'; vehicleId: string | null }
  | { kind: 'edit'; item: EditableReimbursement };

/**
 * Prestação de contas de um proprietário num período, no molde da que a administradora já
 * manda toda semana: cabeçalho, cada carro (aluguel − taxa, despesas reembolsadas, descontos),
 * o resumo com o "Total a repassar" verde, o selo de repasse realizado e o comprovante.
 * "Compartilhar" abre a impressão do navegador com a folha clara: salvar em PDF e enviar.
 * `?periodo=` (ou o antigo `?mes=`) escolhe o período; sem ele, o corrente.
 */
@Component({
  selector: 'app-owner-statement',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Só a folha de impressão (prefixada, `@media print`): precisa alcançar o body e o shell.
  encapsulation: ViewEncapsulation.None,
  styleUrl: './owner-statement.print.css',
  providers: [StatementEmail, StatementEdit, VehiclePictures],
  imports: [
    RouterLink,
    DefaultPageLayout,
    BackLink,
    AlertBanner,
    StatusChip,
    ActionsMenu,
    ConfirmDialog,
    StatementCarSection,
    StatementSummary,
    StatementHero,
    StatementSide,
    StatementComplement,
    Icon,
    NgTemplateOutlet,
    MarkPayoutSheet,
    ReimbursementSheet,
    PeriodStepper,
    PayoutLeftOut,
    PayoutTrail,
    ChangePayoutDatesSheet,
    CarSinceSheet,
    EditPayoutSheet,
  ],
  templateUrl: './owner-statement.html',
})
export class OwnerStatement implements OnInit {
  private readonly periods = inject(OwnerPayoutPeriodsService);
  private readonly reimbursements = inject(OwnerReimbursementsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly doc = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dock = inject(DockStore);
  /** Visual novo: o cartão laranja no topo e a ação na barra de baixo. A folha impressa não muda. */
  protected readonly next = inject(UiNext).on;
  protected readonly pictures = inject(VehiclePictures);
  protected readonly email = inject(StatementEmail);
  protected readonly edit = inject(StatementEdit);

  protected readonly ownerId = this.route.snapshot.paramMap.get('id') ?? '';
  /** A leitura do extrato em curso: a seguinte a cancela, para a velha não chegar por último. */
  private reading = Subscription.EMPTY;
  /** Idem para o endereço do comprovante: o de um período não aparece no outro. */
  private receiptReading = Subscription.EMPTY;
  protected readonly history = signal<PeriodOwnerRow[]>([]);
  protected readonly key = signal<string | null>(null);
  protected readonly statement = signal<PeriodStatement | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly receipt = signal<ReceiptView | null>(null);
  protected readonly receiptLoading = signal(false);
  protected readonly marking = signal(false);
  /** Marcar foi recusado e o repasse está sendo lido de novo. */
  protected readonly reloading = signal(false);
  protected readonly sheet = signal<SheetState | null>(null);
  protected readonly deleting = signal<ReimbursementItem | null>(null);
  protected readonly undoing = signal(false);
  protected readonly busy = signal(false);
  /** Desfazer recusado (409 do back): a mensagem fica na página, como o back escreveu. */
  protected readonly undoError = signal<string | null>(null);
  protected readonly printing = signal(false);
  protected readonly direction = signal(0);

  protected readonly loading = computed(() => this.statement() === null && this.error() === null);
  protected readonly locked = computed(() => this.statement()?.status === 'PAID');
  protected readonly can = recordRights('PAYOUTS');
  /** Datas e reembolsos: enquanto o período não foi repassado, por quem pode mexer em repasses. */
  protected readonly editable = computed(() => !this.locked() && this.can.change());
  protected readonly today = todayInBusinessTz();
  protected readonly markable = computed(() => {
    const s = this.statement();
    return !!s && canMarkPeriod(s.period, this.today);
  });
  /** Envio por e-mail: período encerrado, com carro e o back respondeu a leitura do proprietário. */
  protected readonly emailable = computed(() => {
    const s = this.statement();
    return !!s && this.can.change() && this.markable() && s.cars.length > 0 && this.email.owner() !== null;
  });
  /** Dito pelo back: no lugar do vazio, "Itens incluídos em repasse posterior". */
  protected readonly settledLater = computed(() => !!this.statement()?.settledLater);
  /** Só num back anterior, que marca depois do fim. */
  protected readonly markFrom = computed(() => {
    const s = this.statement();
    return s && s.complement === undefined ? addDays(s.period.end, 1) : null;
  });
  /** O período corre e já tem o que repassar: o que acontece com o que chegar depois. */
  protected readonly early = computed(() => {
    const s = this.statement();
    return s && statementState(s, this.today) === 'early' ? lateArrivals(s.period.end) : null;
  });
  private readonly later = viewChild(StatementComplement);
  /** O mesmo chip das linhas de período; liquidado por um repasse posterior conta como pago. */
  protected readonly chip = computed(() => {
    const s = this.statement();
    if (!s) return null;
    const status = s.settledLater ? 'PAID' : s.status;
    const chipOf = this.next() ? periodChip : breakdownChip;
    const differenceCents = s.complement?.differenceCents ?? null;
    const shown = !s.settledLater && (differenceCents ?? 0) > 0 ? 'PARTIAL' : status;
    const chip = chipOf({ status: shown, paidOn: s.paidOn, end: s.period.end, totalCents: s.totalCents, differenceCents }, this.today);
    // Mais de um Pix: os dois dias, ou nenhum quando não cabem.
    const days = shown === 'PAID' && !s.settledLater ? pixDays(s).length : 0;
    if (days < 2) return chip;
    return { ...chip, label: days === 2 ? `Pago em ${pixDaysText(s, dayMonth)}` : 'Pago' };
  });
  /** Fechado em R$ 0,00: marcar não é sugerido, mas segue nos 3 pontos. */
  protected readonly emptyMarkable = computed(() => {
    const s = this.statement();
    return !!s && s.status === 'PENDING' && statementState(s, this.today) === 'none';
  });
  protected readonly index = computed(() => this.history().findIndex((r) => r.period.key === this.key()));
  protected readonly older = computed(() => {
    const i = this.index();
    return i >= 0 ? (this.history()[i + 1] ?? null) : null;
  });
  protected readonly newer = computed(() => {
    const i = this.index();
    return i > 0 ? this.history()[i - 1] : null;
  });
  protected readonly isCurrent = computed(() => this.index() === 0);
  protected readonly navTitle = computed(() => {
    const s = this.statement();
    if (s) return payoutTitle(s.period);
    const row = this.history()[this.index()];
    return row ? payoutTitle(row.period) : 'Período';
  });
  protected readonly currentLabel = computed(() =>
    this.edit.details()?.datesChosen ? 'Período atual, datas escolhidas' : 'Período atual',
  );
  /** Embaixo do título, na pílula do visual novo. */
  protected readonly periodDetail = computed(() => {
    const s = this.statement();
    if (!s || !this.next()) return null;
    if (this.locked()) return this.today <= s.period.end ? 'Repassado antes do fim' : 'Período fechado';
    if (this.edit.details()?.datesChosen) return 'Datas escolhidas';
    if (s.period.frequency === 'MONTHLY') return null;
    return s.period.frequency === 'WEEKLY' ? 'Repasse semanal' : 'Repasse quinzenal';
  });
  /**
   * A folha: hoje é a própria tela. No visual novo só existe ao imprimir, ou escondida quando há
   * comprovante em imagem, que precisa ter baixado antes da impressão.
   */
  protected readonly paper = computed(() => !this.next() || this.printing() || !!this.receipt()?.image);
  protected readonly administrator = computed(
    () => this.statement()?.administratorName || this.session.getItem('selectedCompanyName') || 'Administradora',
  );
  /**
   * "5ª semana · 07/12 a 13/12" quando todos os aluguéis recebidos são da mesma semana do
   * contrato (o caso de um carro); senão o título do período.
   */
  protected readonly docPeriod = computed(() => {
    const s = this.statement();
    if (!s) return '';
    const weeks = new Set(s.cars.flatMap((c) => c.rentLines.map((l) => l.weekNumber)));
    if (s.period.frequency === 'WEEKLY' && weeks.size === 1) {
      const [week] = [...weeks];
      if (week > 0) return `${rentWeekLabel({ weekNumber: week })} · ${periodRange(s.period)}`;
    }
    return payoutTitle(s.period);
  });
  protected readonly vehicleOptions = computed<ReimbursementVehicleOption[]>(() =>
    (this.statement()?.cars ?? []).map((c) => ({
      id: c.vehicleId,
      label: [this.next() ? formatPlate(c.plate) : c.plate, [c.brand, c.model].filter(Boolean).join(' ')].filter(Boolean).join(' · '),
    })),
  );
  protected readonly sheetVehicles = computed<ReimbursementVehicleOption[]>(() => {
    const state = this.sheet();
    const all = this.vehicleOptions();
    if (state?.kind === 'new' && state.vehicleId) return all.filter((v) => v.id === state.vehicleId);
    return all;
  });
  protected readonly editing = computed(() => {
    const state = this.sheet();
    return state?.kind === 'edit' ? state.item : null;
  });

  constructor() {
    effect((onCleanup) => {
      const s = this.statement();
      if (!this.next() || !s) return;
      const state = statementState(s, this.today);
      const ready = (state === 'ready' || state === 'early') && this.can.change();
      const settle = state === 'partial' && this.can.change();
      const dates = nothingReceived(s) && this.can.change();
      onCleanup(
        untracked(() =>
          this.dock.take({
            label: () => (dates ? 'Mudar datas' : settle ? 'Repassar a diferença' : ready ? 'Marcar como repassado' : 'Compartilhar'),
            icon: () => (dates ? 'calendar' : ready || settle ? 'check' : 'upload'),
            // Embaixo do cartão laranja o botão da barra é o claro.
            quiet: () => !dates && heroLook(state) === 'due',
            run: () => (dates ? this.changeDates() : settle ? this.settle() : ready ? this.marking.set(true) : this.share()),
          }),
        ),
      );
    });
    effect(() => {
      const ids = (this.statement()?.cars ?? []).map((c) => c.vehicleId);
      if (this.next()) untracked(() => this.pictures.load(ids));
    });
  }

  ngOnInit(): void {
    if (!this.email.owner()) this.email.load(this.ownerId);
    this.periods.periods(this.ownerId, HISTORY_LIMIT).subscribe({
      next: (rows) => {
        this.history.set(rows);
        const params = this.route.snapshot.queryParamMap;
        const known = rows.find((r) => r.period.key === params.get('mes'));
        // `periodo` fora da lista ainda pode existir (datas escolhidas): quem decide é o extrato.
        const asked = params.get('periodo') ?? '';
        const key = PERIOD_KEY.test(asked) ? asked : (known ?? rows[0])?.period.key;
        if (!key) {
          this.error.set('Este proprietário ainda não tem períodos de repasse.');
          return;
        }
        this.open(key, false);
      },
      error: (err: unknown) =>
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar os períodos.')),
    });
  }

  /** Abre um período; `soft` recarrega sem esqueleto (depois de uma ação). */
  protected open(key: string, soft: boolean): void {
    this.key.set(key);
    this.error.set(null);
    this.undoError.set(null);
    if (!soft) {
      this.statement.set(null);
      this.receipt.set(null);
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { periodo: key, mes: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    this.edit.load(this.ownerId, key, soft);
    this.reading.unsubscribe();
    this.receiptReading.unsubscribe();
    this.receiptLoading.set(false);
    this.reading = this.periods.statement(this.ownerId, key).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (s) => {
        const blocked = this.reloading() ? cannotMark(s, this.today) : null;
        this.reloading.set(false);
        if (blocked) {
          this.closeMark();
          this.notifications.warning(blocked);
        }
        this.statement.set(s);
        this.history.update((rows) => withPeriod(rows, s));
        this.loadReceipt(s);
        if (canMarkPeriod(s.period, this.today)) this.email.loadStatus(this.ownerId, key);
      },
      error: (err: unknown) => {
        // Sem o repasse de agora não há o que confirmar: a folha sai e o motivo fica na página.
        if (this.reloading()) this.closeMark();
        const message = this.apiErrors.messageFor(err, 'Não foi possível carregar o extrato.');
        const unknown =
          this.index() < 0 && err instanceof HttpErrorResponse && (err.status === 400 || err.status === 404);
        this.error.set(unknown ? 'Período não encontrado. Escolha um período nas setas acima.' : message);
      },
    });
  }

  protected step(row: PeriodOwnerRow | null, direction: number): void {
    if (!row) return;
    this.direction.set(direction);
    this.open(row.period.key, false);
  }

  protected goCurrent(): void {
    const first = this.history()[0];
    if (first) this.step(first, 1);
  }

  protected retry(): void {
    const key = this.key();
    if (key) this.open(key, false);
    else this.ngOnInit();
  }

  /** "Mudar datas", de onde for: o título, o menu, "nada recebido" ou a folha de marcar. */
  protected changeDates(): void {
    this.closeMark();
    this.edit.sheet.set({ kind: 'dates' });
  }

  protected settle(): void {
    this.later()?.settling.set(true);
  }

  protected askUndoSettle(): void {
    this.later()?.undoing.set(true);
  }

  protected closeMark(): void {
    this.marking.set(false);
    this.reloading.set(false);
  }

  /** Marcar foi recusado: a folha espera o repasse de agora (`open` diz se ainda dá para marcar). */
  protected rereadMark(s: PeriodStatement): void {
    this.reloading.set(true);
    this.reopen(s.period.start, s.period.key);
  }

  /** Os períodos podem ter mudado: lê a lista e abre o que contém o dia (`key` se nenhum contém). */
  protected reopen(day: string, key: string): void {
    this.periods.periods(this.ownerId, HISTORY_LIMIT).subscribe({
      next: (rows) => {
        this.history.set(rows);
        const row = rows.find((r) => r.period.start <= day && day <= r.period.end);
        this.open(row?.period.key ?? key, true);
      },
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        this.open(key, true);
      },
    });
  }

  private loadReceipt(s: PeriodStatement): void {
    if (s.status !== 'PAID' || !s.hasReceipt) {
      this.receipt.set(null);
      return;
    }
    this.receiptLoading.set(true);
    this.receiptReading = this.periods.receiptUrl(this.ownerId, s.period.key).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ url }) => {
        this.receiptLoading.set(false);
        this.receipt.set({ url, image: isImageUrl(url) });
      },
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        this.receiptLoading.set(false);
        this.receipt.set(null);
      },
    });
  }

  protected onMarked(s: PeriodStatement): void {
    this.open(s.period.key, true);
  }

  /**
   * Datas ou "conta desde" salvos: os vizinhos também mudam (a chave de um período é o primeiro
   * dia dele), então a lista do seletor vem de novo junto com o extrato.
   */
  protected onRecalculated(key: string | null, saved: PeriodStatement | null): void {
    if (!key) return;
    if (saved) this.statement.set(saved);
    this.periods.periods(this.ownerId, HISTORY_LIMIT).subscribe({
      next: (rows) => {
        const s = this.statement();
        this.history.set(s ? withPeriod(rows, s) : rows);
      },
      error: (err: unknown) =>
        this.notifications.error(
          this.apiErrors.messageFor(err, 'A mudança foi salva, mas a lista de períodos não atualizou. Recarregue a página.'),
        ),
    });
    this.open(key, true);
  }

  /** Comprovante enviado depois (ou trocado), pelo menu. */
  protected onReceiptPicked(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const key = this.key();
    if (!file || !key) return;
    this.busy.set(true);
    this.periods.uploadReceipt(this.ownerId, key, file).subscribe({
      next: () => {
        this.busy.set(false);
        this.notifications.success('Comprovante anexado.');
        this.open(key, true);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.notifications.error(this.apiErrors.messageFor(err, 'Não foi possível anexar o comprovante.'));
      },
    });
  }

  protected confirmUndo(): void {
    const key = this.key();
    if (!key) return;
    this.busy.set(true);
    this.periods.unmark(this.ownerId, key).subscribe({
      next: () => {
        this.busy.set(false);
        this.undoing.set(false);
        this.notifications.success('Repasse desfeito. O período voltou a ser calculado.');
        this.reopen(this.statement()?.period.start ?? key, key);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.undoing.set(false);
        const message = this.apiErrors.messageFor(err, 'Não foi possível desfazer o repasse.');
        const lost = isAnswerLost(err);
        // A releitura limpa o aviso: ele entra depois dela.
        if (lost) this.open(key, true);
        this.undoError.set(lost ? UNDO_LOST : message);
      },
    });
  }

  protected addReimbursement(vehicleId: string | null): void {
    this.sheet.set({ kind: 'new', vehicleId });
  }

  protected editReimbursement(item: ReimbursementItem): void {
    this.sheet.set({
      kind: 'edit',
      item: { ...item, amountCents: item.cents },
    });
  }

  protected onReimbursementSaved(): void {
    this.notifications.success('Reembolso salvo.');
    const key = this.key();
    if (key) this.open(key, true);
  }

  protected confirmDelete(): void {
    const item = this.deleting();
    if (!item) return;
    this.busy.set(true);
    this.reimbursements.remove(item.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.deleting.set(null);
        this.notifications.success('Reembolso excluído.');
        const key = this.key();
        if (key) this.open(key, true);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.deleting.set(null);
        this.notifications.error(this.apiErrors.messageFor(err, 'Não foi possível excluir o reembolso.'));
      },
    });
  }

  /**
   * "Compartilhar": a folha vira papel claro (`theme-paper`), o resto da página some na
   * impressão e o nome do arquivo sugerido é o da prestação de contas.
   */
  protected share(): void {
    const view = this.doc.defaultView;
    const s = this.statement();
    if (!view || !s) return;
    const previousTitle = this.doc.title;
    const body = this.doc.body;
    const restore = () => {
      body.classList.remove('mch-printing');
      this.doc.title = previousTitle;
      this.printing.set(false);
      view.removeEventListener('afterprint', restore);
    };
    this.printing.set(true);
    this.cdr.detectChanges();
    body.classList.add('mch-printing');
    this.doc.title = statementFileName(s);
    view.addEventListener('afterprint', restore);
    this.destroyRef.onDestroy(restore);
    view.print();
  }

  protected readonly pixDaysText = pixDaysText;
}
