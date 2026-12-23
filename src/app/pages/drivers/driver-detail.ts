import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { BackLink } from '../../components/core/back-link/back-link';
import { listReturn } from '../../components/lists/list-return';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { DetailActions } from '../../components/core/detail-actions/detail-actions';
import { Icon } from '../../components/core/icon/icon';
import { DataListMenuItem } from '../../components/lists/data-list/data-list-menu-item';
import { NgTemplateOutlet } from '@angular/common';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { InviteShare } from '../../components/invite-share/invite-share';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { DriverService } from '../../services/driver.service';
import { InvitesService } from '../../services/invites.service';
import { SessionService } from '../../services/session.service';
import { DriverDocumentsCard } from './driver-documents-card';
import { DriverContactsCard } from './driver-contacts-card';
import { DriverAddressCard } from './driver-address-card';
import { LinkedFinesCard } from '../../components/fines/linked-fines-card';
import { NotesPanel } from '../../components/notes/notes-panel';
import { DriverResponse, DriverStatus, MARITAL_STATUS_LABELS } from '../../types/driver.types';
import { driverStatusMeta, rentalStatusMeta } from '../../utils/status-maps';
import { RentalService } from '../rentals/rental.service';
import { RentalListItemDto } from '../../types/rental.types';
import { PersonNamePipe } from '../../pipes/person-name.pipe';
import { formatCep, formatPersonName } from '../../utils/display-format';
import { ActionsMenu } from '../../components/core/actions-menu/actions-menu';
import { OnboardingNextStep } from '../../components/onboarding-path/onboarding-next-step';

@Component({
  selector: 'app-driver-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PersonNamePipe,
    BackLink,
    RouterLink,
    DefaultPageLayout,
    PageCard,
    ConfirmDialog,
    DetailActions,
    DataListMenuItem,
    Icon,
    NgTemplateOutlet,
    AlertBanner,
    InviteShare,
    DriverDocumentsCard,
    DriverContactsCard,
    ActionsMenu,
    OnboardingNextStep,
    DriverAddressCard,
    LinkedFinesCard,
    NotesPanel,
  ],
  templateUrl: './driver-detail.html',
})
export class DriverDetail implements OnInit {
  private readonly driverService = inject(DriverService);
  private readonly rentalService = inject(RentalService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly invites = inject(InvitesService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly list = listReturn('/motoristas');

  protected readonly driver = signal<DriverResponse | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly deleteOpen = signal(false);
  protected readonly deleting = signal(false);
  protected readonly toggleStatusOpen = signal(false);
  protected readonly togglingStatus = signal(false);
  protected readonly actionError = signal<string | null>(null);
  protected readonly inviting = signal(false);

  /**
   * The invite just sent from this page and the accept link the creation answer carried.
   * Component state only: dropped by "Concluir", replaced by a new send, gone with the
   * page. Never stored, never logged.
   */
  protected readonly sentInvite = signal<{
    email: string;
    link: string;
    companyName: string | null;
  } | null>(null);

  /**
   * FEAT — o convite de motorista NASCE DO CADASTRO.
   *
   * Um convite de DRIVER só é aceito se já existir cadastro de motorista naquela
   * empresa com aquele e-mail de CONTATO: o aceite faz o vínculo por
   * `contacts.email`. Convidar a partir de um motorista que já existe elimina o
   * estado impossível por construção — foi exatamente ele que quebrou em
   * produção (convite aceito, transação revertida, convite eternamente PENDING,
   * reenviar nunca resolvendo).
   *
   * Por isso o e-mail usado é SEMPRE `contact.email` do cadastro, e nunca um
   * digitado à parte: um convite com e-mail diferente do contato recria o mesmo
   * defeito.
   */
  protected readonly inviteState = computed<'ready' | 'no-email' | 'linked'>(() => {
    const d = this.driver();
    if (d?.userId) return 'linked';
    return d?.contact?.email?.trim() ? 'ready' : 'no-email';
  });

  /**
   * Por que uma frase e não um botão escondido: um botão que some é
   * indistinguível de uma tela quebrada. Quem olha precisa saber POR QUE não
   * pode convidar e o que fazer a respeito.
   */
  protected readonly inviteBlockedReason = computed<string | null>(() => {
    switch (this.inviteState()) {
      case 'no-email':
        return 'Este motorista não tem e-mail cadastrado no contato. Edite o cadastro e informe um e-mail para poder convidá-lo.';
      case 'linked':
        return 'Este motorista já tem acesso ao aplicativo.';
      default:
        return null;
    }
  });

  protected readonly rentals = signal<RentalListItemDto[]>([]);
  protected readonly rentalsLoading = signal(false);
  protected readonly activeRental = computed<RentalListItemDto | null>(() => {
    const list = this.rentals();
    // ACTIVE takes precedence over RESERVED (driver becomes WORKING in both,
    // see backend RentalService.create) so the banner reflects the ongoing rental.
    return (
      list.find((r) => r.status === 'ACTIVE') ??
      list.find((r) => r.status === 'RESERVED') ??
      null
    );
  });

  protected readonly activeRentalBanner = computed(() => {
    const rental = this.activeRental();
    if (!rental) return null;
    if (rental.status === 'RESERVED') {
      return {
        label: 'Aluguel reservado',
        container: 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30',
        eyebrow: 'text-amber-700 dark:text-amber-300',
        body: 'text-amber-900 dark:text-amber-200',
        link: 'text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-200',
        icon: 'clock' as const,
      };
    }
    return {
      label: 'Aluguel ativo',
      container: 'bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30',
      eyebrow: 'text-blue-700 dark:text-blue-300',
      body: 'text-blue-900 dark:text-blue-200',
      link: 'text-blue-700 dark:text-blue-300 hover:text-blue-900 dark:hover:text-blue-200',
      icon: 'arrow' as const,
    };
  });
  protected readonly recentRentals = computed(() => this.rentals().slice(0, 5));

  protected readonly maritalStatusLabel = computed(() => {
    const status = this.driver()?.maritalStatus;
    return status ? (MARITAL_STATUS_LABELS[status] ?? null) : null;
  });

  protected readonly statusInfo = computed(() => {
    const s = this.driver()?.status;
    if (!s) return { label: '—', chip: 'bg-chip-neutral text-fg-soft' };
    const meta = driverStatusMeta(s);
    return { label: meta.label, chip: meta.chip };
  });

  /**
   * Contatos de terceiros (FEAT-0067). O contrato diz "sempre lista, nunca
   * null", mas a view não estoura se um backend antigo omitir a chave — mesma
   * postura fail-closed do `isAppDriver` (ver driver.types.ts).
   */
  protected readonly thirdPartyContacts = computed(
    () => this.driver()?.thirdPartyContacts ?? [],
  );

  /** PENDING_ONBOARDING: out of rentals until the driver completes the CNH and address. */
  protected readonly registrationPending = computed(
    () => this.driver()?.registrationStatus === 'PENDING_ONBOARDING',
  );

  protected readonly expiringSoon = computed(() => {
    const iso = this.driver()?.licenseExpiry;
    if (!iso) return false;
    const days = (new Date(iso + 'T00:00:00').getTime() - Date.now()) / 86400000;
    return days < 30;
  });

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.load(id);
      this.loadRentals(id);
    }
  }

  protected invite(): void {
    const d = this.driver();
    const email = d?.contact?.email?.trim();
    if (!email || this.inviting() || this.inviteState() !== 'ready') return;

    this.inviting.set(true);
    this.actionError.set(null);
    this.sentInvite.set(null);

    // Reusa o MESMO service da tela de convites: duplicar a criação aqui faria
    // as duas telas divergirem no contrato sem ninguém perceber.
    this.invites.create({ email, role: 'DRIVER', name: d?.name ?? undefined }).subscribe({
      next: (invite) => {
        this.inviting.set(false);
        this.notifications.success(`Convite enviado para ${email}.`);
        const link = invite?.acceptUrl?.trim();
        if (link) {
          const company = this.session.getItem('selectedCompanyName')?.trim();
          this.sentInvite.set({ email, link, companyName: company || null });
        }
      },
      error: (err: HttpErrorResponse) => {
        this.inviting.set(false);
        /*
         * A mensagem vem do SERVIDOR, não de um mapa local. Medido no backend:
         * o 409 da criação tem duas causas com textos próprios — "Já existe um
         * convite pendente para o e-mail: <e-mail>" e "Este usuário já é membro
         * da empresa." O 409 do mapa de convites diz "mudou de status enquanto
         * você agia sobre ele", que descreve ação sobre convite EXISTENTE e
         * estaria errado aqui.
         */
        this.actionError.set(
          this.apiErrors.messageFor(err, 'Não foi possível enviar o convite.'),
        );
      },
    });
  }

  protected dismissSentInvite(): void {
    this.sentInvite.set(null);
  }

  /** Um contato mudou: recarrega o motorista sem o esqueleto de carregamento. */
  protected reload(): void {
    const id = this.driver()?.id;
    if (!id) return;
    this.driverService.getOne(id).subscribe({
      next: (d) => this.driver.set(d),
      error: (err: HttpErrorResponse) =>
        this.actionError.set(this.apiErrors.messageFor(err, 'Não foi possível atualizar os contatos.')),
    });
  }

  private load(id: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.driverService.getOne(id).subscribe({
      next: (d) => {
        this.driver.set(d);
        this.loading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(this.apiErrors.messageFor(err, 'Motorista não encontrado.'));
        this.loading.set(false);
      },
    });
  }

  private loadRentals(driverId: string): void {
    this.rentalsLoading.set(true);
    // We rely on a fresh HTTP call — the rentals list signal in RentalService is
    // shared with the rentals page, so we don't read from it.
    this.rentalService.list({ driverId, size: 20, page: 0 }).subscribe({
      next: (res) => {
        this.rentals.set(res.content ?? []);
        this.rentalsLoading.set(false);
      },
      error: () => {
        this.rentals.set([]);
        this.rentalsLoading.set(false);
      },
    });
  }

  protected rentalStatusInfo(status: RentalListItemDto['status']): { label: string; chip: string } {
    const meta = rentalStatusMeta(status);
    return { label: meta.label, chip: meta.chip };
  }

  protected formatMoney(cents: number): string {
    return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  protected canToggleStatus(): boolean {
    const s = this.driver()?.status;
    return s === 'AVAILABLE' || s === 'SUSPENDED';
  }

  protected canDelete(): boolean {
    return this.driver()?.status !== 'WORKING';
  }

  protected toggleStatusLabel(): string {
    return this.driver()?.status === 'SUSPENDED' ? 'Reativar' : 'Suspender';
  }

  protected askToggleStatus(): void {
    if (!this.canToggleStatus()) return;
    this.toggleStatusOpen.set(true);
  }

  protected cancelToggleStatus(): void {
    if (this.togglingStatus()) return;
    this.toggleStatusOpen.set(false);
  }

  protected confirmToggleStatus(): void {
    const d = this.driver();
    if (!d) return;
    const next: DriverStatus = d.status === 'SUSPENDED' ? 'AVAILABLE' : 'SUSPENDED';
    this.actionError.set(null);
    this.togglingStatus.set(true);
    this.driverService.changeStatus(d.id, next).subscribe({
      next: (updated) => {
        this.driver.set(updated);
        this.togglingStatus.set(false);
        this.toggleStatusOpen.set(false);
        this.notifications.success(
          next === 'SUSPENDED' ? 'Motorista suspenso.' : 'Motorista reativado.',
        );
      },
      error: (err: HttpErrorResponse) => {
        this.togglingStatus.set(false);
        this.toggleStatusOpen.set(false);
        this.actionError.set(this.apiErrors.messageFor(err, 'Não foi possível alterar o status.'));
      },
    });
  }

  protected toggleConfirmMessage(): string {
    const d = this.driver();
    if (!d) return '';
    return d.status === 'SUSPENDED'
      ? `Reativar «${formatPersonName(d.name)}»? O motorista voltará a ficar disponível para novos aluguéis.`
      : `Suspender «${formatPersonName(d.name)}»? O motorista ficará bloqueado para novos aluguéis até ser reativado.`;
  }

  protected askDelete(): void {
    if (!this.canDelete()) {
      this.actionError.set(
        'Motorista em serviço não pode ser excluído. Encerre o aluguel primeiro.',
      );
      return;
    }
    this.deleteOpen.set(true);
  }

  protected cancelDelete(): void {
    if (this.deleting()) return;
    this.deleteOpen.set(false);
  }

  protected confirmDelete(): void {
    const d = this.driver();
    if (!d) return;
    this.actionError.set(null);
    this.deleting.set(true);
    this.driverService.remove(d.id).subscribe({
      next: () => {
        this.notifications.success('Motorista removido.');
        this.router.navigate(['/motoristas']);
      },
      error: (err: HttpErrorResponse) => {
        this.deleting.set(false);
        this.deleteOpen.set(false);
        this.actionError.set(this.apiErrors.messageFor(err, 'Não foi possível excluir.'));
      },
    });
  }

  protected formatDate(iso: string | null | undefined): string {
    if (!iso) return '—';
    if (iso.length === 10) return new Date(iso + 'T00:00:00').toLocaleDateString('pt-BR');
    return new Date(iso).toLocaleDateString('pt-BR');
  }

  protected formatDoc(type: string | null, value: string | null): string {
    if (!type || !value) return '—';
    if (type === 'CPF' && value.length === 11) {
      return `${value.slice(0,3)}.${value.slice(3,6)}.${value.slice(6,9)}-${value.slice(9)}`;
    }
    if (type === 'CNPJ' && value.length === 14) {
      return `${value.slice(0,2)}.${value.slice(2,5)}.${value.slice(5,8)}/${value.slice(8,12)}-${value.slice(12)}`;
    }
    return value;
  }

  protected formatPhone(phone: string | null | undefined): string {
    const d = (phone ?? '').replace(/\D/g, '');
    if (d.length === 11) return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`;
    if (d.length === 10) return `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`;
    return phone ?? '—';
  }

  protected fullAddress(): string {
    const a = this.driver()?.address;
    if (!a) return '—';
    const parts = [
      a.street,
      a.number ? `, ${a.number}` : '',
      a.complement ? ` — ${a.complement}` : '',
    ].join('');
    return `${parts} · ${a.district} · ${a.city}/${a.uf} · CEP ${formatCep(a.cep)}`;
  }
}
