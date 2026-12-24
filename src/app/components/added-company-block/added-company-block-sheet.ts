import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';

import { AlertBanner } from '../alert-banner/alert-banner';
import { FieldControl, FormField } from '../form-field/form-field';
import { LayoutStore } from '../core/layouts/layout.store';
import { PopupMotion } from '../core/popup-motion/popup-motion';
import { AddCompanyService } from '../../services/add-company.service';
import { ApiErrorService } from '../../services/api-error.service';
import { BillingAccessService } from '../../services/billing-access.service';
import { NotificationService } from '../../services/notification.service';
import { SessionService } from '../../services/session.service';
import { AddedCompanyBlockedReason } from '../../types/billing-access.types';
import { AdditionalCompanyPricing } from '../../types/add-company.types';
import { discountWhile, formatBrl, planDisplayName, shortDate } from '../../utils/add-company-copy';

const RESEND_FALLBACK = 'Não foi possível reenviar o convite. Tente novamente.';
const EMAIL_FALLBACK = 'Não foi possível corrigir o e-mail do dono. Tente novamente.';
const CHECKOUT_FALLBACK = 'Não foi possível iniciar o pagamento. Tente novamente.';

/**
 * The sheet over a company added through "Adicionar locadora" that waits for its first payment
 * (canvas "Adicionar locadora (08/12)", artboard 7b, "Aguardando o pagamento do dono").
 *
 * Driven by `blockedReason` of `access-status`; the shell loads this component on demand
 * (`@defer`) so it stays out of the initial bundle. Hard block: no backdrop close and no
 * dismiss; the ways out are paying, the invite actions, and "Trocar de empresa", which opens
 * the "Suas empresas" list (the shell hides this sheet while that list is open).
 */
@Component({
  selector: 'app-added-company-block-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, AlertBanner, FormField, FieldControl, PopupMotion],
  template: `
    <div
      appPopupMotion="popup"
      class="fixed inset-0 z-[70] flex items-end md:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="added-block-title"
      data-testid="added-company-block"
    >
      <div data-popup-veil class="absolute inset-0 bg-neutral-900/45 dark:bg-black/45 backdrop-blur-sm" aria-hidden="true"></div>

      <div
        data-popup-panel
        class="relative w-full md:max-w-md md:w-[92%] bg-surface rounded-t-3xl md:rounded-2xl shadow-2xl
               max-h-[85vh] md:max-h-[90vh] overflow-y-auto flex flex-col"
      >
        <div class="px-5 pt-6 pb-7 flex flex-col gap-5">
          <div
            class="mx-auto w-14 h-14 rounded-2xl flex items-center justify-center bg-primary-500/10 text-primary-600 dark:text-[#FA602E]"
            aria-hidden="true"
          >
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
              stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          </div>

          <div class="flex flex-col gap-2 text-center">
            <h2 id="added-block-title" class="text-xl font-bold text-fg">{{ title() }}</h2>
            @if (body(); as text) {
              <p class="text-sm leading-[22px] text-fg-muted" data-testid="added-block-body">{{ text }}</p>
            }
            @if (inviteDates(); as dates) {
              <p class="text-sm text-fg-subtle" data-testid="added-block-dates">{{ dates }}</p>
            }
          </div>

          @if (planRow(); as row) {
            <div class="flex flex-col gap-2">
              <div class="flex items-center gap-3 rounded-xl bg-canvas px-4 py-3.5" data-testid="added-block-plan">
                <span class="flex-1 min-w-0 flex flex-col">
                  <b class="text-base font-semibold text-fg">{{ row.title }}</b>
                  <span class="text-sm text-fg-subtle">{{ row.detail }}</span>
                </span>
              </div>
            </div>
          }

          @if (error(); as message) {
            <app-alert-banner variant="error" [message]="message" />
          }

          @if (editingEmail()) {
            <form class="flex flex-col gap-4" (submit)="saveEmail($event)" novalidate data-testid="owner-email-form">
              <app-form-field
                label="E-mail do dono"
                controlId="added-owner-email"
                [required]="true"
                [control]="emailControl"
                [messages]="emailMessages"
              >
                <input
                  appFieldControl
                  [formControl]="emailControl"
                  type="email"
                  inputmode="email"
                  autocomplete="email"
                  placeholder="nome@empresa.com.br"
                  class="w-full min-h-11 px-4 py-2.5 border rounded-lg text-base bg-transparent text-fg-body
                         focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                />
              </app-form-field>
              <div class="flex flex-col gap-2">
                <button
                  type="submit"
                  [disabled]="busy()"
                  [attr.aria-busy]="busy() ? 'true' : null"
                  class="w-full min-h-12 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-base font-bold
                         disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                >
                  {{ busy() ? 'Salvando…' : 'Salvar' }}
                </button>
                <button
                  type="button"
                  (click)="cancelEmail()"
                  class="mx-auto min-h-11 px-3 rounded-lg text-sm font-medium text-fg-subtle hover:text-fg-soft
                         focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                >
                  Voltar
                </button>
              </div>
            </form>
          } @else {
            <div class="flex flex-col gap-2">
              @if (canResend()) {
                <button
                  type="button"
                  (click)="resend()"
                  [disabled]="busy()"
                  [attr.aria-busy]="busy() ? 'true' : null"
                  data-testid="resend-invite"
                  class="w-full min-h-12 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-base font-bold
                         disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                >
                  {{ busy() ? 'Enviando…' : 'Reenviar convite' }}
                </button>
              } @else if (canPay()) {
                <button
                  type="button"
                  (click)="pay()"
                  [disabled]="busy()"
                  [attr.aria-busy]="busy() ? 'true' : null"
                  data-testid="pay-card"
                  class="w-full min-h-12 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-base font-bold
                         disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                >
                  {{ busy() ? 'Abrindo…' : 'Pagar com cartão' }}
                </button>
              }
              <button
                type="button"
                (click)="switchCompany()"
                data-testid="switch-company"
                class="w-full min-h-12 rounded-xl bg-canvas text-fg text-base font-semibold hover:bg-surface-sunken
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
              >
                Trocar de empresa
              </button>
              @if (canFixEmail()) {
                <button
                  type="button"
                  (click)="editEmail()"
                  data-testid="fix-owner-email"
                  class="self-center min-h-11 px-3 rounded-lg text-sm font-semibold text-primary-700 dark:text-[#FA602E]
                         hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                >
                  Corrigir o e-mail do dono
                </button>
              }
            </div>
          }
        </div>
      </div>
    </div>
  `,
})
export class AddedCompanyBlockSheet implements OnInit {
  readonly reason = input.required<AddedCompanyBlockedReason>();

  private readonly service = inject(AddCompanyService);
  private readonly access = inject(BillingAccessService);
  private readonly layout = inject(LayoutStore);
  private readonly session = inject(SessionService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly editingEmail = signal(false);
  private readonly pricing = signal<AdditionalCompanyPricing[]>([]);
  /** E-mail from the per-tab note written at creation; access-status' own e-mail wins. */
  private readonly notedOwnerEmail = signal<string | null>(null);
  /** Set after "Corrigir o e-mail do dono" saved, until access-status is read again. */
  private readonly savedOwnerEmail = signal<string | null>(null);

  protected readonly emailControl = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.email, Validators.maxLength(180)],
  });
  protected readonly emailMessages: Readonly<Record<string, string>> = {
    required: 'Informe o e-mail do dono.',
    email: 'Informe um e-mail válido.',
  };

  protected readonly awaitingOwner = computed(() => this.reason() === 'AWAITING_OWNER_PAYMENT');
  private readonly companyName = computed(() => this.layout.selectedTenant().name);
  /** `additional` of access-status: who pays, and the owner invite (AWAITING_OWNER_PAYMENT). */
  private readonly info = computed(() => this.access.status()?.additional ?? null);
  private readonly invite = computed(() => (this.awaitingOwner() ? this.info() : null));
  /** `viewerPays` of access-status; `null` when the backend did not send it. */
  private readonly viewerPaysFlag = computed(() => {
    const flag = this.info()?.viewerPays;
    return typeof flag === 'boolean' ? flag : null;
  });
  private readonly payerName = computed(() => this.info()?.payerName?.trim() || null);
  private readonly ownerEmail = computed(
    () => this.savedOwnerEmail() ?? this.invite()?.ownerEmail?.trim() ?? this.notedOwnerEmail(),
  );
  private readonly role = computed(() => {
    this.layout.selectedTenant();
    return this.session.getCompanyRoleFromToken();
  });
  /**
   * The invited owner, after accepting, is the OWNER of this company; before the accept the only
   * OWNER is the creator, who is the one person access-status sends the e-mail to unmasked.
   */
  private readonly viewerIsOwner = computed(() => {
    if (!this.awaitingOwner()) return false;
    const flag = this.viewerPaysFlag();
    if (flag !== null) return flag;
    return this.role() === 'OWNER' && !!this.invite()?.ownerEmail?.includes('***');
  });
  /** The creator turns MANAGER when the owner accepts: nothing left to resend or fix. */
  private readonly ownerAccepted = computed(
    () => this.awaitingOwner() && (this.viewerIsOwner() || this.role() === 'MANAGER'),
  );
  private readonly ownerDeclined = computed(() => this.invite()?.ownerDeclined === true);

  /** A resend after the accept or the refusal answers 409. */
  protected readonly canResend = computed(
    () => this.awaitingOwner() && !this.ownerAccepted() && !this.ownerDeclined(),
  );
  protected readonly canFixEmail = computed(() => this.awaitingOwner() && !this.ownerAccepted());
  /** Only the payer gets a checkout (anyone else: 404). `viewerPays` decides when sent. */
  protected readonly canPay = computed(() => {
    const flag = this.viewerPaysFlag();
    if (flag !== null) return flag;
    return !this.awaitingOwner() || this.viewerIsOwner();
  });

  protected readonly title = computed(() => {
    if (this.canPay()) return 'Aguardando o pagamento';
    const payer = this.payerName();
    if (payer) return `Aguardando o pagamento por ${payer}`;
    return this.awaitingOwner() ? 'Aguardando o pagamento do dono' : 'Aguardando o pagamento';
  });

  protected readonly body = computed(() => {
    if (this.canPay()) {
      return 'Só com cartão. A locadora abre assim que o pagamento for confirmado.';
    }
    if (!this.awaitingOwner()) {
      return `A ${this.companyName()} abre quando ${this.payerName() ?? 'quem cadastrou'} pagar o 1º mês.`;
    }
    if (this.ownerAccepted()) return `A ${this.companyName()} abre quando o dono pagar o 1º mês.`;
    const email = this.ownerEmail();
    if (this.ownerDeclined()) {
      return `${email || 'O dono'} recusou o convite. Corrija o e-mail para mandar um convite novo.`;
    }
    if (!email) return null;
    return `A ${this.companyName()} abre quando ${email} aceitar o convite e pagar o 1º mês.`;
  });

  /** "Convite enviado em 08/12 · Vale até 15/12", while the invite is still open. */
  protected readonly inviteDates = computed(() => {
    if (!this.canResend()) return null;
    const sent = shortDate(this.invite()?.inviteSentAt);
    const until = shortDate(this.invite()?.inviteExpiresAt);
    const parts = [sent ? `Convite enviado em ${sent}` : '', until ? `Vale até ${until}` : ''];
    const line = parts.filter(Boolean).join(' · ');
    return line || null;
  });

  /** "Pro, pago pelo dono" / "R$ 134,91/mês (10% de desconto enquanto você administrar)". */
  protected readonly planRow = computed(() => {
    const plan = this.access.status()?.plan ?? null;
    if (!plan) return null;
    const row = this.pricing().find((p) => p.planCode === plan.code) ?? null;
    const name = row?.name || planDisplayName(plan.code) || plan.name;
    const price = row ? row.discountedPrice : plan.price;
    const detail = row
      ? `${formatBrl(price)}/mês ${discountWhile(row.discountPercent, 'você')}`
      : `${formatBrl(price)}/mês`;
    return { title: this.awaitingOwner() && !this.canPay() ? `${name}, pago pelo dono` : name, detail };
  });

  ngOnInit(): void {
    const companyId = this.companyId();
    const note = this.service.readReturnNote();
    if (note && note.companyId === companyId) this.notedOwnerEmail.set(note.ownerEmail);
    this.service
      .pricing()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (rows) => this.pricing.set(rows), error: () => void 0 });
  }

  protected resend(): void {
    const companyId = this.companyId();
    if (!companyId || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.service.resendInvite(companyId).subscribe({
      next: () => {
        this.busy.set(false);
        this.notifications.success('Convite enviado');
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(this.apiErrors.messageFor(err, RESEND_FALLBACK));
      },
    });
  }

  protected editEmail(): void {
    this.error.set(null);
    this.emailControl.reset(this.ownerEmail() ?? '');
    this.editingEmail.set(true);
  }

  protected cancelEmail(): void {
    this.error.set(null);
    this.editingEmail.set(false);
  }

  protected saveEmail(event?: Event): void {
    // A bare <form> (no FormGroup directive): stop the browser's own submit.
    event?.preventDefault();
    const companyId = this.companyId();
    if (!companyId || this.busy()) return;
    if (this.emailControl.invalid) {
      this.emailControl.markAsTouched();
      return;
    }
    const email = this.emailControl.value.trim();
    this.busy.set(true);
    this.error.set(null);
    this.service.updateOwnerEmail(companyId, email).subscribe({
      next: () => {
        this.busy.set(false);
        this.savedOwnerEmail.set(email);
        // The new invite clears the refusal and moves the dates: read access-status again.
        this.access.refresh().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ error: () => void 0 });
        const note = this.service.readReturnNote();
        if (note && note.companyId === companyId) {
          this.service.writeReturnNote({ ...note, ownerEmail: email });
        }
        this.editingEmail.set(false);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(this.apiErrors.messageFor(err, EMAIL_FALLBACK));
      },
    });
  }

  /** The payer (the creator, or the owner who accepted): the card checkout of this company, in this tab; Stripe brings the person back. */
  protected pay(): void {
    const companyId = this.companyId();
    if (!companyId || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.service.checkout(companyId).subscribe({
      next: (url) => {
        if (!url) {
          this.busy.set(false);
          this.error.set(CHECKOUT_FALLBACK);
          return;
        }
        this.service.goToCheckout(url);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(this.apiErrors.messageFor(err, CHECKOUT_FALLBACK));
      },
    });
  }

  /** Opens "Suas empresas" (drawer on phones); the shell hides this sheet while it is open. */
  protected switchCompany(): void {
    if (this.layout.isMobile()) this.layout.openMobile();
    if (!this.layout.isTenantOpen()) this.layout.toggleTenant();
  }

  private companyId(): string | null {
    return this.session.getItem('selectedCompanyId');
  }
}
