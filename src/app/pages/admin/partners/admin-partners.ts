import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { PageCard } from '../../../components/core/page-card/page-card';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import {
  DataList,
  DataListActions,
  DataListCell,
  type DataListColumn,
} from '../../../components/lists/data-list/data-list';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import type { AdminPartner } from '../../../types/admin-partner.types';
import { AdminPartnersService } from './admin-partners.service';
import { ChangePartnerPlanSheet } from './change-plan-sheet';
import { MakePartnerSheet } from './make-partner-sheet';
import {
  isActivePartner,
  partnerBrl,
  partnerDay,
  pendingStartLine,
  removedLine,
  sinceLine,
} from './partner-copy';
import { PartnerLink } from './partner-link';
import { PartnerStatsTiles } from './partner-stats-tiles';
import { RemovePartnerDialog } from './remove-partner-dialog';

/**
 * Admin › Parceiros (canvas "Parceiros (08/12)", quadros 1 a 4). Um card por parceiro no celular e a
 * tabela do kit da lista de Empresas no computador: nome, plano, o link com Copiar link e WhatsApp e
 * os números do que o link trouxe. "Tornar parceiro" mora no ⋮ do topo; trocar plano e remover, no
 * ⋮ de cada parceiro. As ações só aparecem para quem tem `empresa.gerir` (o mesmo gate do bônus de
 * veículos); o servidor confere de novo.
 */
@Component({
  selector: 'app-admin-partners',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    RouterLink,
    DefaultPageLayout,
    PageCard,
    AlertBanner,
    ActionsMenu,
    StatusChip,
    DataList,
    DataListCell,
    DataListActions,
    DataListMenuItem,
    PartnerLink,
    PartnerStatsTiles,
    MakePartnerSheet,
    ChangePartnerPlanSheet,
    RemovePartnerDialog,
  ],
  templateUrl: './admin-partners.html',
})
export class AdminPartners implements OnInit {
  private readonly service = inject(AdminPartnersService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly caps = inject(AdminCapabilitiesService);

  protected readonly partners = signal<AdminPartner[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly makeOpen = signal(false);
  protected readonly planTarget = signal<AdminPartner | null>(null);
  protected readonly removeTarget = signal<AdminPartner | null>(null);

  protected readonly canManage = computed(() => this.caps.can('empresa.gerir'));
  protected readonly countLine = computed(() => {
    const n = this.partners().filter((p) => isActivePartner(p)).length;
    return n === 1 ? '1 parceiro' : `${n} parceiros`;
  });

  protected readonly columns: readonly DataListColumn<AdminPartner>[] = [
    { key: 'partner', header: 'Parceiro', primary: true, value: (p) => p.companyName },
    { key: 'link', header: 'Link de indicação', value: (p) => p.link },
    { key: 'signups', header: 'Cadastros', kind: 'integer', end: true, value: (p) => p.stats.signups },
    { key: 'withVehicle', header: 'Com carro', kind: 'integer', end: true, value: (p) => p.stats.withVehicle },
    { key: 'withRental', header: 'Com aluguel', kind: 'integer', end: true, value: (p) => p.stats.withRental },
    { key: 'paying', header: 'Pagando', kind: 'integer', end: true, value: (p) => p.stats.paying },
    { key: 'revenue', header: 'Receita recebida', kind: 'money-cents', end: true, value: (p) => p.stats.revenueCents },
  ];

  protected readonly rowId = (p: AdminPartner): string => p.companyId;
  protected readonly kebabLabel = (p: AdminPartner): string => `Ações do parceiro ${p.companyName}`;

  ngOnInit(): void {
    // Sem as capacidades, o ⋮ fica fechado (falha fechada); a lista aparece de qualquer jeito.
    this.caps.ensureLoaded().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.service
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.partners.set(list);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.loading.set(false);
          this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar os parceiros.'));
        },
      });
  }

  protected since(p: AdminPartner): string {
    return sinceLine(p);
  }

  protected sinceShort(p: AdminPartner): string {
    return `Desde ${partnerDay(p.since)}`;
  }

  protected pending(p: AdminPartner): string | null {
    return pendingStartLine(p);
  }

  protected removed(p: AdminPartner): string | null {
    return removedLine(p);
  }

  protected isActive(p: AdminPartner): boolean {
    return isActivePartner(p);
  }

  protected brl(cents: number): string {
    return partnerBrl(cents);
  }

  protected openPartner(p: AdminPartner): void {
    void this.router.navigate(['/admin/parceiros', p.companyId]);
  }

  // ------------------------------------------------------------------ Tornar parceiro
  protected openMake(): void {
    this.makeOpen.set(true);
  }

  protected closeMake(): void {
    this.makeOpen.set(false);
  }

  protected onCreated(partner: AdminPartner): void {
    this.partners.update((list) => [partner, ...list.filter((p) => p.companyId !== partner.companyId)]);
    const pending = pendingStartLine(partner);
    this.notifications.success(
      pending ? `${partner.companyName} virou parceira. ${pending}` : `${partner.companyName} virou parceira.`,
    );
  }

  // ------------------------------------------------------------------ Trocar plano
  protected openPlan(p: AdminPartner): void {
    this.planTarget.set(p);
  }

  protected closePlan(): void {
    this.planTarget.set(null);
  }

  protected onPlanChanged(partner: AdminPartner): void {
    this.replace(partner);
    this.notifications.success(`${partner.companyName} agora está no ${partner.planName}.`);
  }

  // ------------------------------------------------------------------ Remover
  protected openRemove(p: AdminPartner): void {
    this.removeTarget.set(p);
  }

  protected closeRemove(): void {
    this.removeTarget.set(null);
  }

  /**
   * O servidor mantém o removido na lista (`active: false`, `removedAt`), com 7 dias para assinar:
   * a linha fica, marcada como removida, até a próxima leitura trazer a data do servidor.
   */
  protected onRemoved(p: AdminPartner): void {
    this.removeTarget.set(null);
    const removedAt = new Date().toISOString();
    this.partners.update((list) =>
      list.map((x) => (x.companyId === p.companyId ? { ...x, active: false, removedAt } : x)),
    );
    this.notifications.success(`${p.companyName} deixou de ser parceira.`);
  }

  private replace(partner: AdminPartner): void {
    this.partners.update((list) =>
      list.map((p) => (p.companyId === partner.companyId ? { ...p, ...partner } : p)),
    );
  }
}
