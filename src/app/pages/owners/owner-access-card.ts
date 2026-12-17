import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable } from 'rxjs';

import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerAccessService } from '../../services/owner-access.service';
import { OwnerAccessStatus } from '../../types/owner-access.types';
import { OWNER_ACCESS_CHIP } from '../../utils/owner-access-view';
import { fullDate } from '../../utils/owners-view';

/** O que o proprietário vê quando entra: a frase curta do cartão. */
export const OWNER_ACCESS_SCOPE =
  'Ele entra com Google ou com CPF e um código no e-mail, e só consulta: os carros dele, as ' +
  'multas desses carros, os repasses e o nome do motorista. Não altera nada.';

/**
 * "Acesso do proprietário" no detalhe do proprietário: o estado (sem acesso, convite enviado,
 * ativo), convidar com o e-mail do cadastro (editável), reenviar e revogar com confirmação.
 */
@Component({
  selector: 'app-owner-access-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ListGroup, ListRow, StatusChip, ConfirmDialog],
  template: `
    <app-list-group heading="Acesso do proprietário" data-owner-access>
      @if (loading()) {
        <div appListRow aria-busy="true">
          <span class="t"><small>Carregando…</small></span>
        </div>
      } @else if (loadError()) {
        <div appListRow>
          <span class="t"><small role="alert">Não foi possível ver o acesso agora.</small></span>
          <button type="button" (click)="load()" class="v add min-h-11 px-2">Tentar de novo</button>
        </div>
      } @else if (status(); as s) {
        <div appListRow>
          <span class="t">
            <b>{{ headline() }}</b>
            <small>{{ detail() }}</small>
          </span>
          <app-status-chip [tone]="chip().tone" size="sm" data-owner-access-state>{{ chip().label }}</app-status-chip>
        </div>

        @if (inviting()) {
          <form class="px-4 pb-4 pt-1" (submit)="onSubmit($event)" novalidate data-owner-access-form>
            <label for="owner-access-email" class="mb-2 block text-sm font-medium text-fg-soft">
              E-mail do proprietário
            </label>
            <input
              id="owner-access-email"
              type="email"
              autocomplete="email"
              inputmode="email"
              [formControl]="email"
              [attr.aria-invalid]="emailInvalid()"
              [attr.aria-describedby]="formError() ? 'owner-access-error' : null"
              class="w-full rounded-xl border border-edge-field bg-surface-muted px-4 py-3 text-base
                     text-fg-body focus:border-primary-600 focus:ring-2 focus:ring-primary-600"
              data-owner-access-email
            />
            @if (formError(); as msg) {
              <p id="owner-access-error" role="alert" class="mt-2 text-sm text-rose-700 dark:text-rose-300">
                {{ msg }}
              </p>
            }
            <div class="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                (click)="cancelInvite()"
                class="min-h-11 rounded-xl px-4 text-sm font-medium text-fg-soft hover:bg-surface-sunken"
              >
                Cancelar
              </button>
              <button
                type="submit"
                [disabled]="busy()"
                data-owner-access-send
                class="min-h-11 rounded-xl bg-primary-500 px-5 text-sm font-semibold text-white
                       hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {{ busy() ? 'Enviando…' : 'Enviar convite' }}
              </button>
            </div>
          </form>
        } @else {
          @if (actionError(); as msg) {
            <p role="alert" class="px-4 pb-1 text-sm text-rose-700 dark:text-rose-300">{{ msg }}</p>
          }
          @switch (s.state) {
            @case ('NONE') {
              <button type="button" appListRow (click)="openInvite()" data-owner-access-invite>
                <span class="t"><b class="text-primary-700! dark:text-primary-300!">Convidar</b></span>
              </button>
            }
            @case ('INVITED') {
              <button type="button" appListRow (click)="resend()" [disabled]="busy()" data-owner-access-resend>
                <span class="t"><b class="text-primary-700! dark:text-primary-300!">{{ busy() ? 'Reenviando…' : 'Reenviar' }}</b></span>
              </button>
              <button type="button" appListRow danger (click)="confirming.set(true)" data-owner-access-revoke>
                <span class="t"><b>Cancelar convite</b></span>
              </button>
            }
            @case ('ACTIVE') {
              <button type="button" appListRow danger (click)="confirming.set(true)" data-owner-access-revoke>
                <span class="t"><b>Revogar acesso</b></span>
              </button>
            }
          }
        }
        <p class="px-4 pb-4 text-[13px] text-fg-subtle" data-owner-access-scope>{{ scope }}</p>
      }
    </app-list-group>

    <app-confirm-dialog
      [open]="confirming()"
      [title]="status()?.state === 'ACTIVE' ? 'Revogar acesso' : 'Cancelar convite'"
      [message]="confirmMessage()"
      [confirmLabel]="status()?.state === 'ACTIVE' ? 'Revogar' : 'Cancelar convite'"
      variant="danger"
      [busy]="busy()"
      (confirmed)="revoke()"
      (cancelled)="confirming.set(false)"
    />
  `,
})
export class OwnerAccessCard implements OnInit {
  private readonly access = inject(OwnerAccessService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly doc = inject(DOCUMENT);
  private autoInvitePending = true;

  readonly ownerId = input.required<string>();
  readonly ownerName = input('');
  /** E-mail do cadastro: o convite começa com ele, e dá para trocar. */
  readonly ownerEmail = input<string | null>(null);
  /**
   * Veio do atalho "Convidar proprietário" (`?convidar=1`): ao ler o estado, abre o formulário
   * se ainda não há acesso, ou só rola até o cartão. Avisa `autoInviteDone` depois, para o
   * detalhe tirar o parâmetro da URL.
   */
  readonly autoInvite = input(false);
  readonly autoInviteDone = output<void>();

  protected readonly scope = OWNER_ACCESS_SCOPE;
  protected readonly status = signal<OwnerAccessStatus | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal(false);
  protected readonly inviting = signal(false);
  protected readonly busy = signal(false);
  protected readonly confirming = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  private readonly submitted = signal(false);

  protected readonly email = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.email, Validators.maxLength(180)],
  });

  protected readonly chip = computed(() => OWNER_ACCESS_CHIP[this.status()?.state ?? 'NONE']);
  protected readonly emailInvalid = computed(() => this.submitted() && this.formError() !== null);
  protected readonly headline = computed(() => {
    const s = this.status();
    if (s?.state === 'ACTIVE') return 'Ele já entra na área dele';
    if (s?.state === 'INVITED') return 'Convite aguardando resposta';
    return 'Ainda sem acesso';
  });
  protected readonly detail = computed(() => {
    const s = this.status();
    if (s?.state === 'ACTIVE') return s.email ? `Conta: ${s.email}` : 'Conta ativa';
    if (s?.state === 'INVITED') {
      const until = s.inviteExpiresAt ? ` · vale até ${fullDate(s.inviteExpiresAt)}` : '';
      return `Enviado para ${s.email ?? 'o e-mail informado'}${until}`;
    }
    return 'Convide para ele acompanhar os carros sem precisar te perguntar.';
  });
  protected readonly confirmMessage = computed(() => {
    const name = this.ownerName() || 'O proprietário';
    return this.status()?.state === 'ACTIVE'
      ? `${name} deixa de entrar na área do proprietário. Dá para convidar de novo depois.`
      : `O link do convite deixa de valer. Dá para convidar de novo depois.`;
  });

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.access
      .status(this.ownerId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.status.set(s);
          this.loading.set(false);
          this.runAutoInvite();
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.loading.set(false);
          this.loadError.set(true);
          this.runAutoInvite();
        },
      });
  }

  /** Uma vez só, no primeiro estado lido: NONE abre o formulário; os outros só rolam até aqui. */
  private runAutoInvite(): void {
    if (!this.autoInvite() || !this.autoInvitePending) return;
    this.autoInvitePending = false;
    const invite = this.status()?.state === 'NONE';
    if (invite) this.openInvite();
    afterNextRender(
      () => {
        const root = this.host.nativeElement;
        const field = invite
          ? root.querySelector<HTMLInputElement>('[data-owner-access-email]')
          : null;
        const reduced =
          this.doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
        const target = field?.closest('form') ?? root;
        if (typeof target.scrollIntoView === 'function') {
          target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
        }
        field?.focus({ preventScroll: true });
        this.autoInviteDone.emit();
      },
      { injector: this.injector },
    );
  }

  protected openInvite(): void {
    this.email.setValue(this.ownerEmail() ?? '');
    this.formError.set(null);
    this.actionError.set(null);
    this.submitted.set(false);
    this.inviting.set(true);
  }

  protected cancelInvite(): void {
    this.inviting.set(false);
    this.formError.set(null);
  }

  /** Form sem `[formGroup]`: não há `ngSubmit`, então o `submit` nativo é tratado aqui. */
  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.sendInvite();
  }

  protected sendInvite(): void {
    if (this.busy()) return;
    this.submitted.set(true);
    if (this.email.invalid) {
      this.formError.set('Informe um e-mail válido.');
      return;
    }
    this.formError.set(null);
    this.run(this.access.invite(this.ownerId(), this.email.value), 'Convite enviado.', (msg) =>
      this.formError.set(msg),
    );
  }

  protected resend(): void {
    const email = this.status()?.email;
    if (!email || this.busy()) return;
    this.actionError.set(null);
    this.run(this.access.resend(this.ownerId(), email), 'Convite reenviado.', (msg) =>
      this.actionError.set(msg),
    );
  }

  protected revoke(): void {
    if (this.busy()) return;
    const wasActive = this.status()?.state === 'ACTIVE';
    this.busy.set(true);
    this.actionError.set(null);
    this.access
      .revoke(this.ownerId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.confirming.set(false);
          this.status.set({ state: 'NONE', email: null, inviteExpiresAt: null, emailDelivery: null });
          this.notifications.success(wasActive ? 'Acesso revogado.' : 'Convite cancelado.');
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.busy.set(false);
          this.confirming.set(false);
          this.actionError.set(this.apiErrors.messageFor(err, 'Não foi possível revogar agora.'));
        },
      });
  }

  private run(call: Observable<OwnerAccessStatus>, ok: string, fail: (msg: string) => void): void {
    this.busy.set(true);
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (s) => {
        this.busy.set(false);
        this.inviting.set(false);
        this.status.set(s);
        this.notifications.success(ok);
      },
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        this.busy.set(false);
        fail(this.apiErrors.messageFor(err, 'Não foi possível enviar o convite agora.'));
        // Reenviar é cancelar + convidar: se o convite falhou, o pendente já pode ter sumido.
        // Relê o estado para o cartão nunca afirmar "Convite enviado" sem convite.
        this.refreshStatus();
      },
    });
  }

  /** Relê o estado sem o "Carregando…": o erro da ação continua visível. */
  private refreshStatus(): void {
    this.access
      .status(this.ownerId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => this.status.set(s),
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.status.set(null);
          this.loadError.set(true);
        },
      });
  }
}
