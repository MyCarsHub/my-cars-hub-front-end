import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { ApiErrorService } from '../../../services/api-error.service';
import { ownedErrors } from '../../../services/http-errors.context';
import { inviteErrorCopy } from '../../../services/invite-errors';
import { OwnerAccessService } from '../../../services/owner-access.service';
import { OwnersService } from '../../../services/owners.service';
import { CreateInviteResponse, INVITE_TTL_LABEL } from '../../../types/invite.types';
import { OwnerAccessStatus } from '../../../types/owner-access.types';
import { Owner } from '../../../types/owner.types';
import { OWNER_ACCESS_CHIP, ownerAccessScope } from '../../../utils/owner-access-view';
import { documentLabel, fullDate } from '../../../utils/owners-view';
import { InviteFailures } from './invite-failure';
import { MembersIcon } from './members-icon';

const LOAD_FALLBACK = 'Não foi possível abrir este proprietário agora.';
const SEND_FALLBACK = 'Não foi possível enviar o convite agora.';

/**
 * The owner step of "Convidar pessoa" in Members, after the owner is picked: who, the state
 * of his access, the e-mail (the registration's, editable) and the send. It calls the
 * EXISTING `POST /v1/owners/{id}/access/invite`, the same one the owner detail used, and
 * hands the creation answer (with the one-time link) to the sheet, which shows the "sent"
 * step. An owner who already has access gets no form: his detail is where access is revoked.
 */
@Component({
  selector: 'app-owner-invite-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, AlertBanner, StatusChip, MembersIcon],
  host: { class: 'block' },
  template: `
    @if (loading()) {
      <div class="space-y-3" role="status" aria-label="Carregando proprietário" aria-busy="true">
        <div class="h-[76px] rounded-2xl bg-placeholder-fill animate-pulse motion-reduce:animate-none"></div>
        <div class="h-12 rounded-xl bg-placeholder-fill animate-pulse motion-reduce:animate-none"></div>
      </div>
    } @else if (loadError(); as message) {
      <div class="space-y-3 text-center py-4" data-owner-invite-load-error>
        <p role="alert" class="text-sm text-fg-muted [text-wrap:pretty]">{{ message }}</p>
        <button
          type="button"
          (click)="load()"
          class="press min-h-11 px-5 rounded-full text-sm font-semibold bg-canvas text-fg-soft
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
        >
          Tentar de novo
        </button>
      </div>
    } @else if (owner(); as o) {
      <div class="space-y-4" data-owner-invite-form>
        <div
          class="enter-up rounded-2xl bg-canvas p-4 flex items-center gap-3"
          style="--stagger-i: 0"
          data-owner-invite-who
        >
          <span
            class="size-11 shrink-0 rounded-full bg-surface text-fg-soft
                   grid place-items-center"
            aria-hidden="true"
          >
            <app-members-icon name="key" [size]="18" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block text-base font-semibold text-fg truncate">{{ o.fullName }}</span>
            <span class="block text-sm text-fg-subtle truncate">{{ document(o) }}</span>
          </span>
          <app-status-chip [tone]="chip().tone" size="sm" data-owner-invite-state>{{
            chip().label
          }}</app-status-chip>
        </div>

        @if (state() === 'ACTIVE') {
          <div class="enter-up space-y-3" style="--stagger-i: 1" data-owner-invite-active>
            <p class="text-sm text-fg-muted [text-wrap:pretty]">
              {{ o.fullName }} já entra na área dele{{ activeEmail() }}. Não há convite a enviar.
            </p>
            <a
              [routerLink]="['/proprietarios', o.id]"
              class="press min-h-12 w-full px-5 rounded-full text-sm font-semibold inline-flex items-center
                     justify-center gap-2 bg-canvas text-fg focus:outline-none focus-visible:ring-2
                     focus-visible:ring-primary-400"
            >
              Abrir o proprietário<app-members-icon name="arrowR" [size]="16" />
            </a>
          </div>
        } @else {
          <form
            class="enter-up space-y-4"
            style="--stagger-i: 1"
            novalidate
            (submit)="onSubmit($event)"
            data-owner-invite-email-form
          >
            @if (sendError(); as message) {
              <app-alert-banner variant="error" [message]="message" />
            }
            <div>
              <label for="owner-invite-email" class="mb-1.5 block text-sm font-medium text-fg-soft">
                E-mail do proprietário
              </label>
              <input
                id="owner-invite-email"
                type="email"
                inputmode="email"
                autocomplete="email"
                spellcheck="false"
                maxlength="180"
                enterkeyhint="send"
                placeholder="proprietario@email.com"
                [formControl]="email"
                [attr.aria-invalid]="emailError() ? 'true' : null"
                [attr.aria-describedby]="emailError() ? 'owner-invite-email-error' : 'owner-invite-email-hint'"
                data-owner-invite-email
                class="w-full min-h-12 rounded-xl border border-edge-field dark:border-transparent bg-canvas px-4
                       text-base text-fg placeholder:text-fg-faint focus:outline-none focus:ring-2
                       focus:ring-primary-400"
              />
              @if (emailError(); as message) {
                <p id="owner-invite-email-error" role="alert" class="mt-1.5 text-sm text-rose-700 dark:text-rose-300">
                  {{ message }}
                </p>
              } @else {
                <p id="owner-invite-email-hint" class="mt-1.5 text-[13px] text-fg-subtle [text-wrap:pretty]">
                  {{ hint() }}
                  @if (!o.cpfMasked) {
                    <span class="mt-1 block" data-owner-invite-google>Sem CPF no cadastro, ele entra com a conta Google deste e-mail.</span>
                  }
                </p>
              }
            </div>
            <button
              type="submit"
              [disabled]="sending()"
              [attr.aria-busy]="sending() ? 'true' : null"
              data-owner-invite-send
              class="press min-h-12 w-full px-5 rounded-full text-sm font-semibold inline-flex items-center
                     justify-center gap-2 bg-primary-500 text-white hover:bg-primary-600 disabled:opacity-60
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
            >
              <app-members-icon name="mail" [size]="18" />{{ sendLabel() }}
            </button>
          </form>
        }

        <p class="enter-up text-[13px] text-fg-subtle [text-wrap:pretty]" style="--stagger-i: 2" data-owner-invite-scope>
          {{ scope() }}
        </p>
      </div>
    }
  `,
})
export class OwnerInviteForm implements OnInit {
  private readonly ownersService = inject(OwnersService);
  private readonly access = inject(OwnerAccessService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly failures = new InviteFailures();

  readonly ownerId = input.required<string>();
  /** The creation answer, link included: the sheet moves to its "sent" step with it. */
  readonly created = output<CreateInviteResponse>();

  protected readonly document = documentLabel;
  protected readonly owner = signal<Owner | null>(null);
  protected readonly scope = computed(() => ownerAccessScope(!!this.owner()?.cpfMasked));
  protected readonly status = signal<OwnerAccessStatus | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  /** Read by the sheet: Back waits for the answer. */
  readonly sending = signal(false);
  protected readonly sendError = signal<string | null>(null);
  protected readonly emailError = signal<string | null>(null);

  protected readonly email = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.email, Validators.maxLength(180)],
  });

  protected readonly state = computed(() => this.status()?.state ?? 'NONE');
  protected readonly chip = computed(() => OWNER_ACCESS_CHIP[this.state()]);
  protected readonly sendLabel = computed(() => {
    if (this.sending()) return 'Enviando…';
    return this.state() === 'INVITED' ? 'Enviar de novo' : 'Enviar convite';
  });
  protected readonly activeEmail = computed(() => {
    const email = this.status()?.email;
    return email ? ` com ${email}` : '';
  });
  protected readonly hint = computed(() => {
    const s = this.status();
    if (s?.state === 'INVITED') {
      const until = s.inviteExpiresAt ? `, válido até ${fullDate(s.inviteExpiresAt)}` : '';
      return `Já há um convite para ${s.email ?? 'este proprietário'}${until}. Enviar de novo troca o link.`;
    }
    return `Começa com o e-mail do cadastro, e dá para trocar. O convite vale por ${INVITE_TTL_LABEL}.`;
  });

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    const id = this.ownerId();
    forkJoin([this.ownersService.get(id), this.access.status(id)])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ([detail, status]) => {
          this.owner.set(detail.owner);
          this.status.set(status);
          // A pending invite keeps its address; otherwise the registration's.
          this.email.setValue(
            (status.state === 'INVITED' ? status.email : detail.owner.email) ?? '',
          );
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.loading.set(false);
          this.loadError.set(this.apiErrors.messageFor(err, LOAD_FALLBACK));
        },
      });
  }

  /** A form without `[formGroup]` has no `ngSubmit`: the native submit is handled here. */
  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.send();
  }

  private send(): void {
    const owner = this.owner();
    if (!owner || this.sending()) return;
    this.sendError.set(null);
    // Mobile keyboards append a space after an address; trim BEFORE validating.
    const trimmed = this.email.value.trim();
    if (trimmed !== this.email.value) this.email.setValue(trimmed);
    if (this.email.invalid) {
      this.emailError.set(trimmed ? 'Informe um e-mail válido.' : 'Informe o e-mail do proprietário.');
      return;
    }
    this.emailError.set(null);
    this.sending.set(true);
    this.access
      .inviteWithLink(owner.id, trimmed, ownedErrors())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (invite) => {
          this.sending.set(false);
          this.created.emit(invite);
        },
        error: (err: HttpErrorResponse) => {
          this.sending.set(false);
          this.apiErrors.claim(err);
          // 403 and 429 read the same for every invite. The owner's 404 / 409 carry their own
          // cause (owner gone, already active, e-mail already a member), so the server says it.
          const shared = err.status === 403 || err.status === 429;
          this.sendError.set(
            this.failures.lost(err) ??
              (shared ? inviteErrorCopy(err, 'manage') : null) ??
              this.apiErrors.messageFor(err, SEND_FALLBACK),
          );
        },
      });
  }
}
