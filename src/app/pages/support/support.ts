import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Location, NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import { ExternalNavigationService } from '../../services/external-navigation.service';
import { SupportTicketService } from '../../services/support-ticket.service';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { clearServerErrors } from '../../services/api-error';
import { PopupMotion } from '../../components/core/popup-motion/popup-motion';
import { formatDate } from '../../types/dashboard.types';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { Button } from '../../components/core/button/button';
import { Icon } from '../../components/core/icon/icon';
import { IconRow } from '../../components/core/icon-row/icon-row';
import { ListChevron, ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { PaintedCard } from '../../components/core/painted-card/painted-card';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { AccessService } from '../../services/access.service';
import { ROUTE_ACCESS } from '../../services/route-access';
import { SessionService } from '../../services/session.service';
import { UiNext } from '../../services/ui-next.service';
import {
  MySupportTicket,
  SupportTicketChannel,
  SupportTicketStatus,
} from '../../types/support.types';

const STATUS_LABELS: Readonly<Record<SupportTicketStatus, string>> = {
  OPEN: 'Aberto',
  IN_PROGRESS: 'Em andamento',
  RESOLVED: 'Resolvido',
};

/**
 * Popup de Suporte — renderizado como overlay full-screen (via rota `/suporte`).
 * Usuário descreve o problema, escolhe canal (email ou WhatsApp). Ticket é
 * gravado no backend (audit + painel admin em /admin/suporte); se WhatsApp,
 * também abre wa.me em nova aba com a descrição pré-preenchida.
 * Fechar (Cancelar, backdrop, ESC, X) navega de volta pra rota anterior.
 */
@Component({
  selector: 'app-support',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    NgTemplateOutlet,
    RouterLink,
    AlertBanner,
    FormField,
    FieldControl,
    PopupMotion,
    DefaultPageLayout,
    Button,
    Icon,
    IconRow,
    ListChevron,
    ListGroup,
    ListRow,
    PaintedCard,
    StatusChip,
  ],
  templateUrl: './support.html',
  host: {
    '(document:keydown.escape)': 'onEscape()',
  },
})
export class SupportPage implements OnInit {
  private readonly location = inject(Location);
  private readonly service = inject(SupportTicketService);
  private readonly fb = inject(FormBuilder);
  private readonly externalNav = inject(ExternalNavigationService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);

  private readonly role = inject(SessionService).getCompanyRoleFromToken();
  private readonly access = inject(AccessService);
  private readonly next = inject(UiNext).on;
  private readonly message = viewChild<ElementRef<HTMLTextAreaElement>>('messageBox');

  /** Visual novo: o suporte é uma página, da locadora e do motorista (prancha `MotSuporteTela`). */
  protected readonly paged = computed(
    () =>
      this.next() &&
      (this.role === 'OWNER' ||
        this.role === 'MANAGER' ||
        this.role === 'DRIVER' ||
        this.access.isTeam()),
  );
  /** Só o que a pessoa pode mesmo fazer. */
  protected readonly shortcuts = ([
    { icon: 'key', title: 'Mudar um vencimento', detail: 'Nos 3 pontos da semana, no aluguel', link: '/alugueis', open: this.access.canChange('CHARGES') },
    { icon: 'users', title: 'Cadastrar um motorista', detail: 'Em Motoristas, Novo', link: '/motoristas/novo', open: this.access.admits(ROUTE_ACCESS.driverForm) },
    { icon: 'link', title: 'Ligar a conta Asaas', detail: 'Em Integrações', link: '/configuracoes/integracoes', open: this.access.admits(ROUTE_ACCESS.settings) },
  ] as const).filter(({ open }) => open);

  protected readonly whatsappNumber = environment.supportWhatsapp;
  protected readonly whatsappEnabled = this.whatsappNumber.length > 0;

  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  /**
   * Os tickets abertos por quem está na tela (o servidor recorta por autor). Falhar aqui só
   * omite a seção — o formulário é o motivo de a tela existir e segue funcionando.
   */
  protected readonly tickets = signal<MySupportTicket[]>([]);

  /** Copy overrides per validator key for the `app-form-field` message resolver. */
  protected readonly messageMessages: Readonly<Record<string, string>> = {
    required: 'Descreva seu problema.',
    minlength: 'Descreva seu problema em pelo menos 10 caracteres.',
    maxlength: 'Use no máximo 2000 caracteres.',
  };

  protected readonly form = this.fb.nonNullable.group({
    message: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(2000)]],
  });

  private readonly formValue = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  protected readonly messageLength = computed(() => (this.formValue()?.message ?? '').length);

  ngOnInit(): void {
    this.loadTickets();
  }

  protected statusLabel(ticket: MySupportTicket): string {
    return STATUS_LABELS[ticket.status] ?? ticket.status;
  }

  protected ticketDate(ticket: MySupportTicket): string {
    return formatDate((ticket.createdDate ?? '').slice(0, 10));
  }

  private loadTickets(): void {
    this.service.listMine(0, 5).subscribe({
      next: (res) => this.tickets.set(res?.content ?? []),
      error: () => this.tickets.set([]),
    });
  }

  protected sendViaEmail(): void {
    if (!this.validate()) return;
    this.submit('EMAIL', () => {
      this.notifications.success('Ticket enviado — nosso time responderá por email em breve.');
    });
  }

  protected sendViaWhatsapp(): void {
    if (!this.whatsappEnabled) return;
    if (!this.validate()) return;
    const text = this.form.getRawValue().message.trim();
    this.submit('WHATSAPP', () => {
      const wa = `https://wa.me/${this.whatsappNumber}?text=${encodeURIComponent(text)}`;
      this.externalNav.openExternal(wa);
      this.notifications.success('Ticket registrado e conversa aberta no WhatsApp.');
    });
  }

  /** Esc fecha a janela; na página não há o que fechar. */
  protected onEscape(): void {
    if (!this.paged()) this.close();
  }

  protected close(): void {
    this.location.back();
  }

  /**
   * The "mínimo 10 caracteres" rule belongs to the field, not to the screen banner —
   * `app-form-field` renders it under the textarea from the validator key.
   */
  private validate(): boolean {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      // Na página o WhatsApp fica acima do campo: leva a pessoa até o que falta.
      if (this.paged()) this.message()?.nativeElement.focus();
      return false;
    }
    return true;
  }

  private submit(channel: SupportTicketChannel, onSuccess: () => void): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    clearServerErrors(this.form);
    const message = this.form.getRawValue().message.trim();
    this.service.create({ message, channel }).subscribe({
      next: () => {
        this.saving.set(false);
        this.form.reset({ message: '' });
        onSuccess();
        this.loadTickets();
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        const { formMessage } = this.apiErrors.handleForm(
          err,
          this.form,
          'Não foi possível enviar. Tente novamente.',
        );
        this.error.set(formMessage);
      },
    });
  }
}
