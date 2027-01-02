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
import { RouterLink } from '@angular/router';

import { ActionsMenu } from '../../components/core/actions-menu/actions-menu';
import { Button } from '../../components/core/button/button';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { Icon } from '../../components/core/icon/icon';
import { Initials } from '../../components/core/initials/initials';
import { PageCard } from '../../components/core/page-card/page-card';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { DataListMenuItem } from '../../components/lists/data-list/data-list-menu-item';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerAccessService } from '../../services/owner-access.service';
import { OwnerAccessStatus } from '../../types/owner-access.types';
import {
  MEMBERS_ROUTE,
  OWNER_ACCESS_CHIP,
  ownerAccessScope,
  ownerInviteQuery,
} from '../../utils/owner-access-view';
import { fullDate } from '../../utils/owners-view';

/**
 * "Acesso do proprietário" no detalhe do proprietário: o ESTADO (sem acesso, convite enviado,
 * ativo) e um caminho só para o convite — "Convidar em Membros", que abre Membros com
 * Proprietário e este proprietário já escolhidos. O e-mail, o envio, o reenvio e o
 * cancelamento do convite moram em Membros, como todo convite da empresa. Aqui fica o que não é
 * convite: revogar um acesso ATIVO, com confirmação.
 */
@Component({
  selector: 'app-owner-access-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ActionsMenu,
    Button,
    ConfirmDialog,
    DataListMenuItem,
    Icon,
    Initials,
    PageCard,
    RouterLink,
    StatusChip,
  ],
  template: `
      <app-page-card title="Acesso" data-owner-access>
        @if (status()) {
          <app-status-chip cardActions [tone]="chip().tone" size="sm" data-owner-access-state>{{ chip().label }}</app-status-chip>
        }
        <div class="flex flex-col gap-3 p-4 sm:p-6">
          @if (loading()) {
            <div class="h-12 rounded-inner bg-placeholder-fill animate-pulse motion-reduce:animate-none" aria-busy="true"></div>
          } @else if (loadError()) {
            <div class="flex items-center justify-between gap-3 text-base text-fg-muted">
              <p role="alert">Não foi possível ver o acesso agora.</p>
              <button type="button" appButton="neutral" small class="flex-none" (click)="load()">Tentar de novo</button>
            </div>
          } @else if (status(); as s) {
            <div class="flex items-center gap-3">
              <app-initials class="flex-none" [name]="ownerName() || 'Proprietário'" />
              <p class="min-w-0 flex-1">
                <span class="block text-base text-fg">{{ s.state === 'ACTIVE' ? 'Área do proprietário' : headline() }}</span>
                <span class="block text-sm text-fg-muted text-pretty wrap-anywhere">{{ s.state === 'ACTIVE' ? (s.email ?? 'Conta ativa') : detail() }}</span>
              </p>
              @if (s.state === 'ACTIVE') {
                <app-actions-menu class="-mr-2 flex-none" label="Ações do acesso" heading="Área do proprietário" [subtitle]="s.email ?? null" [pop]="true">
                  <button type="button" dataListMenuItem="danger" (click)="confirming.set(true)" data-owner-access-revoke>
                    <app-icon name="user-minus" [size]="24" /> Revogar acesso
                  </button>
                </app-actions-menu>
              }
            </div>
            @if (actionError(); as msg) {
              <p role="alert" class="text-sm text-danger-note">{{ msg }}</p>
            }
            @if (s.state !== 'ACTIVE') {
              <a
                appButton="outline"
                small
                class="self-start"
                [routerLink]="membersRoute"
                [queryParams]="inviteQuery()"
                data-owner-access-invite
              >Convidar em Membros</a>
              <p class="text-sm text-fg-muted text-pretty" data-owner-access-scope>{{ scope() }}</p>
            }
          }
          <ng-content />
        </div>
      </app-page-card>

    <app-confirm-dialog
      [open]="confirming()"
      title="Revogar acesso"
      [message]="confirmMessage()"
      confirmLabel="Revogar"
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
  readonly hasCpf = input.required<boolean>();
  /**
   * Veio de um link antigo `?convidar=1`: ao ler o estado, rola até o cartão e foca o
   * "Convidar em Membros" (ou o próprio cartão, se ele já tem acesso). Avisa
   * `autoInviteDone` depois, para o detalhe tirar o parâmetro da URL.
   */
  readonly autoInvite = input(false);
  readonly autoInviteDone = output<void>();

  protected readonly scope = computed(() => ownerAccessScope(this.hasCpf()));
  protected readonly membersRoute = MEMBERS_ROUTE;
  protected readonly status = signal<OwnerAccessStatus | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal(false);
  protected readonly busy = signal(false);
  protected readonly confirming = signal(false);
  protected readonly actionError = signal<string | null>(null);

  protected readonly inviteQuery = computed(() => ownerInviteQuery(this.ownerId()));
  protected readonly chip = computed(() => OWNER_ACCESS_CHIP[this.status()?.state ?? 'NONE']);
  /** Enquanto ele não tem acesso; com acesso, o cartão mostra a conta. */
  protected readonly headline = computed(() =>
    this.status()?.state === 'INVITED' ? 'Convite aguardando resposta' : 'Ainda sem acesso',
  );
  protected readonly detail = computed(() => {
    const s = this.status();
    if (s?.state === 'INVITED') {
      const until = s.inviteExpiresAt ? ` · vale até ${fullDate(s.inviteExpiresAt)}` : '';
      return `Enviado para ${s.email ?? 'o e-mail informado'}${until}`;
    }
    return 'Convide para ele acompanhar os carros sem precisar te perguntar.';
  });
  protected readonly confirmMessage = computed(
    () =>
      `${this.ownerName() || 'O proprietário'} deixa de entrar na área do proprietário. ` +
      'Dá para convidar de novo em Membros.',
  );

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

  /** Uma vez só, no primeiro estado lido: rola até o cartão e foca o link para Membros. */
  private runAutoInvite(): void {
    if (!this.autoInvite() || !this.autoInvitePending) return;
    this.autoInvitePending = false;
    afterNextRender(
      () => {
        const root = this.host.nativeElement;
        const link = root.querySelector<HTMLElement>('[data-owner-access-invite]');
        const reduced =
          this.doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
        if (typeof root.scrollIntoView === 'function') {
          root.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
        }
        link?.focus({ preventScroll: true });
        this.autoInviteDone.emit();
      },
      { injector: this.injector },
    );
  }

  protected revoke(): void {
    if (this.busy()) return;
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
          this.notifications.success('Acesso revogado.');
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.busy.set(false);
          this.confirming.set(false);
          this.actionError.set(this.apiErrors.messageFor(err, 'Não foi possível revogar agora.'));
        },
      });
  }
}
