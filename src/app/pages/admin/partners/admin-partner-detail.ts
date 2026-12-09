import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { BackLink } from '../../../components/core/back-link/back-link';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import type { AdminPartner, AdminPartnerDetail, ReferredCompany } from '../../../types/admin-partner.types';
import { AdminPartnersService } from './admin-partners.service';
import { ChangePartnerPlanSheet } from './change-plan-sheet';
import {
  isActivePartner,
  partnerBrl,
  partnerDay,
  partnerDayMonth,
  pendingStartLine,
  referredChip,
  removedLine,
} from './partner-copy';
import { PartnerLink } from './partner-link';
import { PartnerStatsTiles } from './partner-stats-tiles';
import { RemovePartnerDialog } from './remove-partner-dialog';

/**
 * Detalhe do parceiro (canvas Parceiros 5, 6 e 7): plano no topo; Trocar plano e Remover parceiro no
 * ⋮; o link, os números e as locadoras que ele trouxe, com o status no chip e quanto cada uma já
 * pagou. As ações de parceiro pedem `empresa.gerir`, como o bônus de veículos.
 */
@Component({
  selector: 'app-admin-partner-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    DefaultPageLayout,
    BackLink,
    AlertBanner,
    ActionsMenu,
    StatusChip,
    DataListMenuItem,
    PartnerLink,
    PartnerStatsTiles,
    ChangePartnerPlanSheet,
    RemovePartnerDialog,
  ],
  templateUrl: './admin-partner-detail.html',
})
export class AdminPartnerDetailPage implements OnInit {
  private readonly service = inject(AdminPartnersService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly caps = inject(AdminCapabilitiesService);

  protected readonly detail = signal<AdminPartnerDetail | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly planOpen = signal(false);
  protected readonly removeOpen = signal(false);

  protected readonly canManage = computed(() => this.caps.can('empresa.gerir'));

  protected readonly headerLine = computed(() => {
    const d = this.detail();
    return d ? `Parceiro desde ${partnerDay(d.since)} · código ${d.code}` : '';
  });
  /** Removido ("Removido em dd/mm — 7 dias para assinar") ou agendado ("Começa em dd/mm…"). */
  protected readonly statusLine = computed(() => {
    const d = this.detail();
    return d ? (removedLine(d) ?? pendingStartLine(d)) : null;
  });
  protected readonly isActive = computed(() => {
    const d = this.detail();
    return d ? isActivePartner(d) : false;
  });
  protected readonly referred = computed(() => this.detail()?.referred ?? []);

  ngOnInit(): void {
    this.caps.ensureLoaded().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('id');
      if (id) this.load(id);
    });
  }

  protected load(id: string): void {
    // Outro parceiro: nada do anterior fica na tela enquanto o novo chega.
    if (this.detail()?.companyId !== id) this.detail.set(null);
    this.loading.set(true);
    this.error.set(null);
    this.service
      .detail(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (d) => {
          this.detail.set({ ...d, referred: d.referred ?? [] });
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.loading.set(false);
          this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar o parceiro.'));
        },
      });
  }

  protected chip(r: ReferredCompany) {
    return referredChip(r.status);
  }

  protected referredLine(r: ReferredCompany): string {
    return `Entrou em ${partnerDayMonth(r.signedUpAt)}`;
  }

  protected brl(cents: number): string {
    return partnerBrl(cents);
  }

  protected openPlan(): void {
    this.planOpen.set(true);
  }

  protected closePlan(): void {
    this.planOpen.set(false);
  }

  protected onPlanChanged(partner: AdminPartner): void {
    this.detail.update((d) => (d ? { ...d, ...partner, referred: d.referred } : d));
    this.notifications.success(`${partner.companyName} agora está no ${partner.planName}.`);
  }

  protected openRemove(): void {
    this.removeOpen.set(true);
  }

  protected closeRemove(): void {
    this.removeOpen.set(false);
  }

  protected onRemoved(): void {
    const name = this.detail()?.companyName ?? 'A empresa';
    this.removeOpen.set(false);
    this.notifications.success(`${name} deixou de ser parceira.`);
    void this.router.navigate(['/admin/parceiros']);
  }
}
