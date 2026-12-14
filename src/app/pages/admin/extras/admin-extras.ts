import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Subscription } from 'rxjs';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { FilterButton, FilterSheet } from '../../../components/core/filter-sheet/filter-sheet';
import { FilterChipGroup } from '../../../components/filter-chip-group/filter-chip-group';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import type {
  ExtraChargeAction,
  ExtraChargeAttention,
  ExtraChargeRow,
} from '../../../types/admin-extra-charges.types';
import { AdminExtrasService } from './admin-extras.service';
import { ExtraActionSheet } from './extra-action-sheet';
import { ExtraRow } from './extra-row';
import { ExtrasHeartbeat } from './extras-heartbeat';
import {
  KIND_OPTIONS,
  NO_FILTERS,
  STATUS_OPTIONS,
  activeFilterCount,
  applyFilters,
  countLine,
  posterView,
  resolutionMessage,
  type ExtrasFilters,
  type KindFilter,
  type StatusFilter,
} from './extras-copy';

/** O servidor devolve no máximo esta quantidade (`AdminExtraChargeService.LIST_LIMIT`). */
const LIST_LIMIT = 200;

interface PendingAction {
  row: ExtraChargeRow;
  action: ExtraChargeAction;
}

/**
 * Extras de uso (admin, Dinheiro): os extras da assinatura que falharam no Stripe ou não foram
 * conferidos, e o batimento do lançador. Ler pede `ver`; Adotar / Retirar / Cancelar pedem
 * `plataforma.operar` e cada uma passa por uma folha de confirmação. A API já devolve só o que
 * pede conferência; Situação e Tipo filtram na tela, atrás do botão Filtros.
 */
@Component({
  selector: 'app-admin-extras',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    DefaultPageLayout,
    ExtraActionSheet,
    ExtraRow,
    ExtrasHeartbeat,
    FilterButton,
    FilterChipGroup,
    FilterSheet,
  ],
  templateUrl: './admin-extras.html',
})
export class AdminExtras {
  private readonly api = inject(AdminExtrasService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notify = inject(NotificationService);
  private readonly caps = inject(AdminCapabilitiesService);

  private readonly sheet = viewChild(ExtraActionSheet);

  protected readonly data = signal<ExtraChargeAttention | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Relógio da última leitura: "hoje, 14:45" e o batimento são relativos a ele. */
  private readonly loadedAt = signal(Date.now());

  protected readonly filters = signal<ExtrasFilters>(NO_FILTERS);
  protected readonly filtersOpen = signal(false);
  protected readonly draftStatus = signal<StatusFilter>('ALL');
  protected readonly draftKind = signal<KindFilter>('ALL');
  protected readonly statusOptions = STATUS_OPTIONS;
  protected readonly kindOptions = KIND_OPTIONS;

  protected readonly expandedId = signal<string | null>(null);
  protected readonly pending = signal<PendingAction | null>(null);
  protected readonly busy = signal(false);
  protected readonly conflict = signal<string | null>(null);

  protected readonly canOperate = computed(() => this.caps.can('plataforma.operar'));
  protected readonly rows = computed(() => this.data()?.rows ?? []);
  protected readonly shown = computed(() => applyFilters(this.rows(), this.filters()));
  protected readonly filterCount = computed(() => activeFilterCount(this.filters()));
  protected readonly poster = computed(() => {
    const data = this.data();
    return data ? posterView(data.poster, this.loadedAt()) : null;
  });
  protected readonly count = computed(() =>
    countLine(this.shown().length, this.rows().length, LIST_LIMIT),
  );

  private loadSub: Subscription | null = null;

  constructor() {
    this.load();
    inject(DestroyRef).onDestroy(() => this.loadSub?.unsubscribe());
  }

  protected reload(): void {
    this.load();
  }

  protected toggleRow(row: ExtraChargeRow): void {
    this.expandedId.update((id) => (id === row.id ? null : row.id));
  }

  protected openFilters(): void {
    const f = this.filters();
    this.draftStatus.set(f.status);
    this.draftKind.set(f.kind);
    this.filtersOpen.set(true);
  }

  protected clearDraft(): void {
    this.draftStatus.set('ALL');
    this.draftKind.set('ALL');
  }

  protected applyFilters(): void {
    this.filters.set({ status: this.draftStatus(), kind: this.draftKind() });
  }

  protected clearFilters(): void {
    this.filters.set(NO_FILTERS);
  }

  protected ask(row: ExtraChargeRow, action: ExtraChargeAction): void {
    this.conflict.set(null);
    this.busy.set(false);
    this.pending.set({ row, action });
  }

  protected confirm(): void {
    const pending = this.pending();
    if (!pending || this.busy()) return;
    this.busy.set(true);
    this.api.resolve(pending.row.id, pending.action).subscribe({
      next: (res) => {
        this.busy.set(false);
        this.notify.success(resolutionMessage(res));
        this.sheet()?.close();
        this.expandedId.set(null);
        this.load();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        // Em qualquer falha a linha é relida: a retirada pode ter apagado o item no Stripe e
        // perdido a corrida no livro (409), e um 5xx não diz até onde a ação chegou.
        this.load(pending.row.id);
        // 5xx e sem rede: o interceptor já avisou; a folha fica para tentar de novo.
        if (!(err instanceof HttpErrorResponse) || err.status < 400 || err.status >= 500) return;
        // 4xx (409): mostra o porquê que veio da API, sem afirmar que nada mudou.
        this.conflict.set(
          this.apiErrors.messageFor(err, 'A linha mudou durante a conferência; confira a lista.'),
        );
      },
    });
  }

  protected onSheetClosed(): void {
    this.pending.set(null);
    this.conflict.set(null);
    this.busy.set(false);
  }

  /** `focusId`: a linha da folha aberta é trocada pela versão nova (ou some com a lista). */
  private load(focusId: string | null = null): void {
    this.loadSub?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.loadSub = this.api.attention().subscribe({
      next: (data) => {
        this.loadedAt.set(Date.now());
        this.data.set(data);
        this.loading.set(false);
        if (focusId) this.refreshPending(data.rows, focusId);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar os extras.'));
      },
    });
  }

  private refreshPending(rows: readonly ExtraChargeRow[], id: string): void {
    const fresh = rows.find((r) => r.id === id);
    this.pending.update((p) => (p && fresh ? { ...p, row: fresh } : p));
    if (!fresh && this.expandedId() === id) this.expandedId.set(null);
  }
}
