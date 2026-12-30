import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { ReactiveFormsModule, FormBuilder } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { PrimaryInput } from '../../components/primary-input/primary-input';
import { AuthService } from '../../services/auth.service';
import { AccessService } from '../../services/access.service';
import { SessionService } from '../../services/session.service';
import { BillingService, isFreePlanInForce } from '../../services/billing.service';
import { LoggerService } from '../../services/logger.service';
import { environment } from '../../../environments/environment';
import { SubscriptionResponse } from '../../types/billing.types';
import { UserCompanies } from '../../types/user-companies';
import { MeResponse, UserDocument } from '../../types/me-response.type';
import { TourService } from '../../components/tour/tour.service';
import { companyRoleLabel } from '../../utils/role-labels';
import { ThemePicker } from '../../components/theme-picker/theme-picker';
import { PersonNamePipe } from '../../pipes/person-name.pipe';
import { UiNext } from '../../services/ui-next.service';
import { ProfileCompany, ProfileNext, ProfilePlan } from './profile-next';

@Component({
  selector: 'app-profile',
  imports: [
    PersonNamePipe,
    ReactiveFormsModule,
    DefaultPageLayout,
    PageCard,
    PrimaryInput,
    ThemePicker,
    ProfileNext,
  ],
  templateUrl: './profile.html',
  styleUrl: './profile.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Profile implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  private readonly authService = inject(AuthService);
  private readonly billingService = inject(BillingService);
  private readonly router = inject(Router);
  private readonly logger = inject(LoggerService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly tour = inject(TourService);
  protected readonly access = inject(AccessService);
  private meSub: Subscription | null = null;

  protected readonly next = inject(UiNext).on;
  protected readonly subscription = this.billingService.subscription;

  /**
   * ACTIVE on the free plan, decided by the PLAN PRICE. This page loads
   * `/plans` on entry precisely so the rule has the row it needs; without it
   * the subscription counts as PAID, never as free. Guessing from a
   * momentarily null `currentPeriodEnd` used to label a paid subscription
   * "Plano gratuito / Sem cobrança".
   */
  protected readonly isFreeActive = computed(() =>
    isFreePlanInForce(this.subscription(), this.billingService.plans()),
  );

  protected readonly name = computed(() => this.session.getItem('name') ?? '—');
  protected readonly email = computed(() => this.session.getItem('email') ?? '—');
  protected readonly selectedCompanyName = computed(
    () => this.session.getItem('selectedCompanyName') ?? '—',
  );
  /**
   * Papel na empresa ativa, lido do TOKEN — a MESMA fonte do `roleGuard` e da
   * trava de plano abaixo.
   *
   * FEAT-0230 — era `getItem('selectedRole')`, e era o ÚLTIMO espelho de papel
   * do app (`rental-form`, `company-settings`, `tour.service`, `sidebar` e
   * `dashboard-home` já leem o token). Este não abria porta nenhuma — é texto —,
   * mas mostrava à pessoa um papel diferente do que o servidor aplica: o espelho
   * é editável por DevTools e fica STALE na troca de empresa, e um papel exibido
   * que discorda do efetivo transforma um 403 legítimo em mistério.
   *
   * `null` (token ausente, expirado ou sem o claim) cai no travessão e não em
   * "Dono": omissão não vira papel, a mesma regra fail-closed de
   * `session.service.ts:getCompanyRoleFromToken`.
   *
   * Na impersonação o token devolve `IMPERSONATED_ROLE`, que é exatamente o valor
   * que `impersonation.service` grava no espelho — a sessão de suporte continua
   * vendo o mesmo papel que via.
   *
   * NÃO confundir com `roleLabel(company.role)` da lista "Empresas com acesso":
   * ali o papel é de CADA linha, não o da empresa ativa, e não há token de outra
   * empresa para consultar.
   */
  protected readonly selectedRole = computed(
    () => this.session.getCompanyRoleFromToken() ?? '—',
  );

  /**
   * Quem pode ABRIR `/billing` — e, portanto, quem pode ver o bloco de plano.
   *
   * FIX-0456 — o bloco tinha trava de DADO (`@if (subscription())`) e nenhuma
   * de PAPEL, então MANAGER e DRIVER viam um botão primário de largura cheia
   * que chama `goToBilling()`. `/billing` é `roleGuard(['OWNER'])`
   * (`app.routes.ts`), e esse guard REDIRECIONA para `/dashboard`: a pessoa
   * tocava, a tela trocava e nada explicava o quê. Pior aqui do que em
   * qualquer outro lugar, porque o Perfil é fixado no rodapé da barra lateral
   * — é a tela que todo motorista alcança de onde estiver.
   *
   * Mesma fonte do guard, o TOKEN, e não o espelho `selectedRole` acima: o
   * espelho é editável por DevTools e fica velho na troca de empresa. Uma
   * trava de UI lida de fonte diferente da do guard é a divergência que este
   * mesmo FIX está removendo da barra lateral.
   */
  protected readonly canManageBilling = computed(
    () => this.session.getCompanyRoleFromToken() === 'OWNER',
  );

  // In-memory only. NEVER persisted — CPF/CNPJ is PII.
  private readonly _document = signal<UserDocument | null>(null);
  protected readonly documentType = computed(() => this._document()?.type ?? 'CPF');
  protected readonly documentMasked = computed(() => {
    const doc = this._document();
    if (!doc) return '—';
    const raw = doc.value;
    if (doc.type === 'CNPJ' && raw.length === 14) {
      return raw.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
    }
    if (doc.type === 'CPF' && raw.length === 11) {
      return raw.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
    }
    return raw;
  });

  protected readonly profileForm = this.fb.group({
    name: [{ value: this.session.getItem('name') ?? '', disabled: true }],
    email: [{ value: this.session.getItem('email') ?? '', disabled: true }],
    document: [{ value: '', disabled: true }],
    company: [{ value: this.session.getItem('selectedCompanyName') ?? '', disabled: true }],
  });

  protected readonly companies = computed<UserCompanies[]>(() => {
    const raw = this.session.getItem('userCompanies');
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as UserCompanies[]) : [];
    } catch {
      return [];
    }
  });

  protected readonly initials = computed(() => {
    const value = this.name();
    if (!value || value === '—') return '?';
    return value
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
  });

  protected readonly nextCompanies = computed<ProfileCompany[]>(() =>
    this.companies().map((company) => ({
      id: company.companyId,
      name: company.companyName,
      role: this.roleLabel(company.role),
      active: this.isActiveTenant(company.companyId),
    })),
  );

  /** A linha do plano no visual novo, com as mesmas regras do cartão de hoje. */
  protected readonly nextPlan = computed<ProfilePlan | null>(() => {
    if (!this.canManageBilling()) return null;
    const sub = this.subscription();
    if (!sub) {
      return {
        eyebrow: 'Assinatura',
        title: 'Sem plano ativo',
        status: '',
        detail: 'Escolha um plano do tamanho da sua frota.',
        pending: false,
        cta: 'Ver Planos',
      };
    }
    const pending = !!this.pendingPlanCode();
    const free = this.isFreeActive();
    const date = this.billingNextDate(sub);
    return {
      eyebrow: this.planEyebrow(),
      title: this.planTitle(),
      status: this.billingStatusLabel(sub),
      detail: free
        ? 'Sem cobrança'
        : `${this.billingCycleLabel(sub)} · ${this.billingDateLabel(sub).toLowerCase()} ${date}`,
      pending,
      cta: pending ? 'Concluir pagamento' : free ? 'Escolher um plano' : 'Gerenciar',
    };
  });

  ngOnInit(): void {
    this.meSub = this.http.get<MeResponse>(`${environment.apiUrl}/auth/me`).subscribe({
      next: (me) => {
        this._document.set(me.document ?? null);
        this.profileForm.patchValue({ document: this.documentMasked() });
      },
      error: () => void 0,
    });
    // Only who sees the plan block asks for it: the server refuses the subscription to everyone else.
    if (!this.canManageBilling()) return;
    // `/plans` is what turns `isFreeActive` from "unknown" into a fact.
    this.billingService
      .loadPlans()
      .pipe(takeUntilDestroyed(this.destroyRef))
      // Warning, not error: without `/plans` the classification degrades to
      // "unknown", which `isFreePlanInForce` deliberately resolves as PAID.
      .subscribe({
        error: (err: unknown) => this.logger.warn('[profile] loadPlans failed', { error: err }),
      });
    this.billingService
      .loadSubscription()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => void 0 });
  }

  ngOnDestroy(): void {
    // Drop the in-memory document reference when leaving the page.
    this._document.set(null);
    this.meSub?.unsubscribe();
  }

  protected roleLabel(role: string): string {
    return companyRoleLabel(role);
  }

  protected isActiveTenant(companyId: string): boolean {
    return this.session.getItem('selectedCompanyId') === companyId;
  }

  protected billingCycleLabel(sub: SubscriptionResponse): string {
    return sub.billingCycle === 'MONTHLY' ? 'Mensal' : 'Anual';
  }

  protected billingStatusLabel(sub: SubscriptionResponse): string {
    switch (sub.status) {
      case 'PENDING':
      case 'INCOMPLETE':
        return 'Aguardando pagamento';
      case 'TRIALING':
        return 'Período de teste';
      case 'ACTIVE':
        return 'Ativa';
      case 'PAST_DUE':
      case 'UNPAID':
        return 'Pagamento pendente';
      case 'PAUSED':
        return 'Pausada';
      case 'CANCELED':
        return 'Cancelada';
      case 'EXPIRED':
        return 'Expirada';
      default:
        return 'Status desconhecido';
    }
  }

  /**
   * Three tones, not two. Only ACTIVE is green; only a genuinely broken state
   * is red. TRIALING (and anything we don't recognise) is NEUTRAL — a running
   * trial is not a problem and must not be dressed as one.
   */
  protected billingStatusTone(sub: SubscriptionResponse): 'healthy' | 'neutral' | 'problem' {
    // A free ACTIVE plan is not a problem, but it is not a paid subscription
    // in force either — green would overstate it.
    if (this.isFreeActive()) return 'neutral';
    switch (sub.status) {
      case 'ACTIVE':
        return 'healthy';
      case 'PAST_DUE':
      case 'UNPAID':
      case 'CANCELED':
      case 'EXPIRED':
        return 'problem';
      case 'TRIALING':
      case 'PAUSED':
      case 'PENDING':
      case 'INCOMPLETE':
        return 'neutral';
      default:
        return 'neutral';
    }
  }

  /**
   * Eyebrow above the plan name. Mirrors /billing: only an ACTIVE
   * subscription may be announced as the plan in force.
   */
  protected readonly planEyebrow = computed<string>(() => {
    if (this.isFreeActive()) return 'Plano gratuito';
    switch (this.subscription()?.status) {
      case 'ACTIVE':
        return 'Plano atual';
      case 'TRIALING':
        return 'Período de teste';
      case 'CANCELED':
      case 'EXPIRED':
        return 'Assinatura encerrada';
      default:
        return 'Assinatura';
    }
  });

  protected readonly planTitle = computed<string>(() => {
    const sub = this.subscription();
    if (!sub) return 'Sem plano ativo';
    switch (sub.status) {
      case 'PENDING':
      case 'INCOMPLETE':
        return 'Nenhum plano ativo';
      default:
        return sub.planName || 'Sem plano ativo';
    }
  });

  /** Plan the user started paying for but never confirmed. */
  protected readonly pendingPlanCode = computed<string | null>(() => {
    const sub = this.subscription();
    if (!sub) return null;
    if (sub.pendingPlanCode) return sub.pendingPlanCode;
    if (sub.status === 'PENDING' || sub.status === 'INCOMPLETE') return sub.planCode;
    return null;
  });

  /** O que acontece na data de `billingNextDate`. Quem não vai renovar não tem próxima cobrança. */
  protected billingDateLabel(sub: SubscriptionResponse): string {
    if (sub.status === 'TRIALING') return 'Fim do teste';
    return sub.cancelAtPeriodEnd ? 'Acesso até' : 'Próxima cobrança';
  }

  protected billingNextDate(sub: SubscriptionResponse): string {
    const iso = sub.status === 'TRIALING' ? sub.trialEndsAt : sub.currentPeriodEnd;
    if (!iso) return '—';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(date);
  }

  protected goToBilling(): void {
    this.router.navigate(['/billing']);
  }

  /**
   * Ponto de reentrada das dicas. Fica no Perfil, e não no Suporte: o Perfil é fixado no rodapé
   * da barra lateral (alcançável de qualquer tela, inclusive no mobile) e já é a casa das ações
   * de conta.
   *
   * Desde o redesenho de 07/12 o tour virou uma dica por tela: rever é religar as dicas, que
   * reaparecem uma por tela. A ida ao Dashboard é só para a primeira já aparecer; quando ela é
   * desviada (o gate do 1º carro manda para `/veiculos/novo`), as dicas continuam religadas e
   * aparecem nas telas seguintes, então não há falha a avisar.
   */
  protected replayTour(): void {
    this.tour.replay();
    void this.router.navigate(['/dashboard']);
  }

  protected logout(): void {
    this.authService.logout();
    this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}
