import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { DockBack } from '../../components/core/dock/dock.store';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { ActionsMenu } from '../../components/core/actions-menu/actions-menu';
import { BottomSheet } from '../../components/core/bottom-sheet/bottom-sheet';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { VehicleSummary } from '../../components/vehicles/vehicle-summary-chip/vehicle-summary-chip';
import { FinesService } from '../../services/fines.service';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import { Fine } from '../../types/fine.types';
import { FineOriginCard } from './fine-origin-card';
import { FineUnlistedCard } from './lookup/fine-unlisted-card';
import { FineLinksCard } from './fine-links-card';
import { FineResponsibilitySheet } from './responsibility/fine-responsibility-sheet';
import { FineDetailTiles } from './detail/fine-detail-tiles';
import { FineNextStep } from './detail/fine-next-step';
import { FineTimeline } from './detail/fine-timeline';
import { FineAppealSheet } from './detail/fine-appeal-sheet';
import { FineAppealsCard } from './detail/fine-appeals-card';
import { canFileAppeal } from './detail/fine-appeal-model';
import { FINE_DETAIL_ACTION_QUERY } from './fine-row';
import { driverChargeRow } from './responsibility/fine-responsibility';
import {
  FineNextAction,
  fineStatusChip,
  fineSubtitle,
  fineTimeline,
} from './detail/fine-detail-model';

/**
 * Detalhe da multa (canvas "Multas: redesenho (15/12)", MultRedDetalhe): voltar em laranja,
 * título com a infração e um chip, só o ⋮ no topo (Editar, Recorrer, Marcar como paga,
 * Excluir); cartões Valor / quem paga / Pontos; Resumo, Próximo passo, Histórico e Origem.
 * No celular o Próximo passo vem primeiro, depois o Histórico.
 */
/** `?acao=cobrar` numa multa que já tem cobrança viva ao motorista. */
export const FINE_CHARGE_EXISTS = 'Já existe uma cobrança para esta multa.';

@Component({
  selector: 'app-fine-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DockBack,
    RouterLink,
    FormsModule,
    NgTemplateOutlet,
    DefaultPageLayout,
    ConfirmDialog,
    ActionsMenu,
    BottomSheet,
    StatusChip,
    AlertBanner,
    FineOriginCard,
    FineUnlistedCard,
    FineLinksCard,
    FineResponsibilitySheet,
    FineDetailTiles,
    FineNextStep,
    FineTimeline,
    FineAppealSheet,
    FineAppealsCard,
  ],
  templateUrl: './fine-detail.html',
})
export class FineDetail implements OnInit {
  private readonly finesService = inject(FinesService);
  private readonly vehiclesService = inject(VehiclesService);
  private readonly driverService = inject(DriverService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly fine = signal<Fine | null>(null);
  protected readonly vehicle = signal<VehicleSummary | null>(null);
  protected readonly driverName = signal<string | null>(null);
  protected readonly loading = signal(false);
  /** Load failure — replaces the page body. */
  protected readonly error = signal<string | null>(null);
  /** Failure of an action taken from the page itself (delete). */
  protected readonly actionError = signal<string | null>(null);
  /**
   * Failure of the "mark as paid" action. Lives in its own signal because it must
   * render INSIDE the pay sheet — a page-level banner sits behind the overlay.
   */
  protected readonly payError = signal<string | null>(null);

  protected readonly deleteOpen = signal(false);
  protected readonly deleting = signal(false);

  protected readonly payOpen = signal(false);
  protected readonly paying = signal(false);
  protected readonly payDate = signal('');
  private readonly paySheet = viewChild<BottomSheet>('paySheet');

  /** FEAT-0658 — folha "Quem paga" aberta, e em que passo começa. */
  protected readonly responsibilitySheet = signal<'pick' | 'charge' | null>(null);
  protected readonly appealOpen = signal(false);

  protected readonly statusChip = computed(() => {
    const f = this.fine();
    return f ? fineStatusChip(f.status) : null;
  });
  protected readonly subtitle = computed(() => {
    const f = this.fine();
    return f ? fineSubtitle(f) : '';
  });
  protected readonly timeline = computed(() => {
    const f = this.fine();
    return f ? fineTimeline(f, this.driverName()) : [];
  });
  protected readonly canMarkAsPaid = computed(() => {
    const s = this.fine()?.status;
    return s === 'PENDING' || s === 'CONTESTED';
  });
  /** Recorrer: o servidor aceita multa não cancelada sem outro recurso aguardando (V211). */
  protected readonly canAppeal = computed(() => {
    const f = this.fine();
    return !!f && canFileAppeal(f);
  });
  protected readonly hasAppeals = computed(() => (this.fine()?.appeals?.length ?? 0) > 0);

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) this.load(id);
  }

  private load(id: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.finesService.getOne(id).subscribe({
      next: (f) => {
        this.fine.set(f);
        this.loading.set(false);
        this.runActionFromUrl(f);
        this.loadVehicle(f.vehicleId);
        if (f.driverId) this.loadDriver(f.driverId);
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(this.apiErrors.messageFor(err, 'Multa não encontrada.'));
        this.loading.set(false);
      },
    });
  }

  private loadVehicle(id: string): void {
    this.vehiclesService.getOne(id).subscribe({
      next: (v) =>
        this.vehicle.set({
          id: v.id,
          plate: v.plate,
          brand: v.brand,
          model: v.model,
          type: v.type,
          hodometer: v.hodometer,
          licensingExpiration: v.licensingExpiration,
        }),
      error: () => this.vehicle.set(null),
    });
  }

  private loadDriver(id: string): void {
    this.driverService.getOne(id).subscribe({
      next: (d) => this.driverName.set(d.name),
      error: () => this.driverName.set(null),
    });
  }

  /**
   * A lista abre o detalhe já na ação (`?acao=cobrar` / `?acao=paga`, FINE_DETAIL_ACTION_QUERY).
   * Abre a folha certa e tira o parâmetro com `replaceUrl`: voltar ou recarregar não reabre.
   * Multa que já não aceita a ação (paga, cobrança viva) só perde o parâmetro.
   */
  private runActionFromUrl(f: Fine): void {
    const q = FINE_DETAIL_ACTION_QUERY;
    const action = this.route.snapshot.queryParamMap?.get(q.param);
    if (!action) return;
    if (action === q.charge && f.status === 'PENDING') {
      const kind = driverChargeRow(f).kind;
      if (kind === 'offer' || kind === 'ended') this.responsibilitySheet.set('charge');
      // O ⋮ da lista não sabe da cobrança (o item não a traz): avisa em vez de abrir outra.
      else if (kind === 'charged') this.notifications.info(FINE_CHARGE_EXISTS);
      else this.responsibilitySheet.set('pick');
    } else if (action === q.paid && this.canMarkAsPaid()) {
      this.openPay();
    }
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [q.param]: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** O botão do Próximo passo. */
  protected onNextAction(action: FineNextAction): void {
    const f = this.fine();
    if (!f) return;
    switch (action) {
      case 'decide':
        this.responsibilitySheet.set('pick');
        return;
      case 'charge':
        this.responsibilitySheet.set('charge');
        return;
      case 'open-charge':
        if (f.driverCharge) this.router.navigate(['/ajustes', f.driverCharge.id]);
        return;
      case 'pay':
        this.openPay();
        return;
    }
  }

  protected askDelete(): void {
    this.deleteOpen.set(true);
  }
  protected cancelDelete(): void {
    if (this.deleting()) return;
    this.deleteOpen.set(false);
  }
  protected confirmDelete(): void {
    const f = this.fine();
    if (!f) return;
    this.actionError.set(null);
    this.deleting.set(true);
    this.finesService.remove(f.id).subscribe({
      next: () => {
        this.notifications.success('Multa removida.');
        this.router.navigate(['/multas']);
      },
      error: (err: HttpErrorResponse) => {
        this.deleting.set(false);
        this.deleteOpen.set(false);
        this.actionError.set(this.apiErrors.messageFor(err, 'Não foi possível excluir.'));
      },
    });
  }

  protected openPay(): void {
    this.payDate.set('');
    this.payError.set(null);
    this.payOpen.set(true);
  }
  protected closePay(): void {
    if (this.paying()) return;
    this.paySheet()?.requestClose();
  }
  protected confirmPay(): void {
    const f = this.fine();
    if (!f || this.paying()) return;
    this.payError.set(null);
    this.paying.set(true);
    this.finesService.pay(f.id, { paidDate: this.payDate() || undefined }).subscribe({
      next: (updated) => {
        this.paying.set(false);
        this.fine.set(updated);
        this.notifications.success('Multa marcada como paga.');
        this.paySheet()?.requestClose(true);
      },
      error: (err: HttpErrorResponse) => {
        this.paying.set(false);
        // Sheet stays open so the message has somewhere visible to live.
        this.payError.set(this.apiErrors.messageFor(err, 'Não foi possível marcar como paga.'));
      },
    });
  }

  /** As folhas salvaram: a multa volta do servidor como ficou. */
  protected onFineUpdated(updated: Fine): void {
    this.fine.set(updated);
  }
}
