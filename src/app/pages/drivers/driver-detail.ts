import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { distinctUntilChanged, map, of, skip, startWith, switchMap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { BackLink } from '../../components/core/back-link/back-link';
import { listReturn } from '../../components/lists/list-return';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { DetailActions } from '../../components/core/detail-actions/detail-actions';
import { Icon } from '../../components/core/icon/icon';
import { DataListMenuItem } from '../../components/lists/data-list/data-list-menu-item';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { InviteShare } from '../../components/invite-share/invite-share';
import { AccessService } from '../../services/access.service';
import { recordRights } from '../../services/record-rights';
import { ROUTE_ACCESS } from '../../services/route-access';
import { isNoAccess } from '../../services/api-error';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { ownedErrors } from '../../services/http-errors.context';
import { DriverService } from '../../services/driver.service';
import { InvitesService } from '../../services/invites.service';
import { SessionService } from '../../services/session.service';
import { type Answer, answer } from './driver-detail/answer';
import { DriverDetailBoard } from './driver-detail/driver-detail-board';
import { DriverDetailLoading } from './driver-detail/driver-detail-loading';
import { DriverResponse, DriverStatus } from '../../types/driver.types';
import { driverStatusMeta } from '../../utils/status-maps';
import { RentalService } from '../rentals/rental.service';
import { RentalVisit } from '../../services/rental-visit';
import { todayInBusinessTz } from '../../utils/business-clock';
import { formatPhoneDisplay } from '../../utils/phone-mask';
import { LoadFailed } from '../../components/core/load-failed/load-failed';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { RentalListItemDto, RentalResponseDto } from '../../types/rental.types';
import { PersonNamePipe } from '../../pipes/person-name.pipe';
import { formatPersonName } from '../../utils/display-format';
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
    AlertBanner,
    InviteShare,
    DriverDetailBoard,
    DriverDetailLoading,
    LoadFailed,
    StatusChip,
    OnboardingNextStep,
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
  private readonly destroyRef = inject(DestroyRef);
  protected readonly access = inject(AccessService);
  protected readonly can = recordRights('DRIVERS');
  protected readonly editLink = computed(() => {
    const id = this.driver()?.id;
    return id && this.can.change() ? ['/motoristas', id, 'editar'] : null;
  });
  protected readonly list = listReturn('/motoristas');
  protected readonly today = signal(todayInBusinessTz());
  protected readonly deleteBlocked =
    'Motorista em serviço não pode ser excluído. Encerre o aluguel primeiro.';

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
   * pode convidar e o que fazer a respeito. Quem já usa o aplicativo tem isso dito sob o nome.
   */
  protected readonly inviteBlockedReason = computed<string | null>(() =>
    this.mayInvite() && this.inviteState() === 'no-email'
      ? 'Este motorista não tem e-mail cadastrado no contato. Edite o cadastro e informe um e-mail para poder convidá-lo.'
      : null,
  );

  /** Inviting belongs to Membros, which no access of the team opens. */
  private readonly mayInvite = computed(() => this.access.admits(ROUTE_ACCESS.settings));
  protected readonly canInvite = computed(() => this.mayInvite() && this.inviteState() === 'ready');

  protected readonly rentals = signal<RentalListItemDto[]>([]);
  protected readonly rentalsLoading = signal(false);
  protected readonly rentalsTotal = signal(0);
  /** A leitura dos aluguéis falhou, ou esta pessoa não tem acesso a eles (403). */
  protected readonly rentalsProblem = signal<'failed' | 'forbidden' | null>(null);
  /** O aluguel em curso com as cobranças. */
  protected readonly rentalDetail = signal<Answer<RentalResponseDto>>(null);
  /** `undefined` = lendo, `'failed'` = não deu, `null` = sem permissão. */
  protected readonly rentalsShown = computed(() => {
    if (this.rentalsLoading()) return undefined;
    const problem = this.rentalsProblem();
    return problem === 'failed' ? problem : problem ? null : this.rentals();
  });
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

  protected readonly title = computed(() => {
    const d = this.driver();
    return d ? formatPersonName(d.name) : 'Motorista';
  });

  protected readonly description = computed(() => {
    const d = this.driver();
    if (!d) return '';
    const phone = d.contact?.phone ? formatPhoneDisplay(d.contact.phone) : '';
    return [phone, d.userId ? 'já usa o aplicativo' : ''].filter(Boolean).join(', ');
  });

  protected readonly statusInfo = computed(() => {
    const s = this.driver()?.status;
    if (!s) return { label: '—', chip: 'bg-chip-neutral text-fg-soft' };
    const meta = driverStatusMeta(s);
    return { label: meta.label, chip: meta.chip };
  });

  /** PENDING_ONBOARDING: out of rentals until the driver completes the CNH and address. */
  protected readonly registrationPending = computed(
    () => this.driver()?.registrationStatus === 'PENDING_ONBOARDING',
  );

  /**
   * O endereço muda para outro motorista sem a tela ser recriada: o que era do primeiro (diálogo
   * aberto, resposta a caminho) fecha antes de o segundo abrir.
   */
  private readonly visit = new RentalVisit();

  constructor() {
    this.visit.startsOver(
      this.driver, this.error, this.deleteOpen, this.deleting, this.toggleStatusOpen,
      this.togglingStatus, this.actionError, this.inviting, this.sentInvite, this.rentals,
      this.rentalsTotal, this.rentalsProblem, this.rentalDetail,
    );
  }

  ngOnInit(): void {
    const first = this.route.snapshot.paramMap.get('id');
    if (first) this.open(first);
    this.route.paramMap
      ?.pipe(
        map((params) => params.get('id')),
        startWith(first),
        distinctUntilChanged(),
        skip(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((id) => {
        this.visit.leave();
        if (id) this.open(id);
      });
  }

  protected open(id = this.route.snapshot.paramMap.get('id') ?? ''): void {
    this.load(id);
    this.loadRentals(id);
  }

  protected leave(): void {
    void this.router.navigate(['/motoristas']);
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
    this.invites.create({ email, role: 'DRIVER', name: d?.name ?? undefined }).pipe(this.visit.ifStillOpen()).subscribe({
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
    this.driverService.getOne(id, ownedErrors()).pipe(this.visit.whileOpen()).subscribe({
      next: (d) => this.driver.set(d),
      error: (err: HttpErrorResponse) =>
        this.actionError.set(this.apiErrors.messageFor(err, 'Não foi possível atualizar os contatos.')),
    });
  }

  private load(id: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.driverService.getOne(id, ownedErrors()).pipe(this.visit.whileOpen()).subscribe({
      next: (d) => {
        this.driver.set(d);
        this.loading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        const missing = err.status === 404;
        this.error.set(
          this.apiErrors.messageFor(
            err,
            missing ? 'Motorista não encontrado.' : 'Não foi possível carregar o motorista.',
          ),
        );
        this.loading.set(false);
      },
    });
  }

  protected loadRentals(driverId: string): void {
    this.rentalsLoading.set(true);
    this.rentalsProblem.set(null);
    // A fresh HTTP call: the rentals list signal in RentalService belongs to the rentals page.
    this.rentalService
      .list({ driverId, size: 20, page: 0 }, { apart: true })
      .pipe(
        switchMap((res) => {
          this.rentals.set(res.content ?? []);
          this.rentalsTotal.set(res.total ?? 0);
          const current = this.activeRental();
          // A falha das cobranças fica no cartão, com tentar de novo.
          return current
            ? answer(this.rentalService.getById(current.id, ownedErrors()))
            : of(null);
        }),
        this.visit.whileOpen(),
      )
      .subscribe({
        next: (detail) => {
          this.rentalDetail.set(detail);
          this.rentalsLoading.set(false);
        },
        error: (err: unknown) => {
          this.rentals.set([]);
          this.rentalsProblem.set(isNoAccess(err) ? 'forbidden' : 'failed');
          this.rentalsLoading.set(false);
        },
      });
  }

  protected canToggleStatus(): boolean {
    const s = this.driver()?.status;
    return this.can.change() && (s === 'AVAILABLE' || s === 'SUSPENDED');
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
    this.driverService.changeStatus(d.id, next).pipe(this.visit.ifStillOpen()).subscribe({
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
      this.actionError.set(this.deleteBlocked);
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
    this.driverService.remove(d.id).pipe(this.visit.ifStillOpen()).subscribe({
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
}
