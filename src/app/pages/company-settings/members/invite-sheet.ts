import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { Subscription } from 'rxjs';
import { RouterLink } from '@angular/router';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import type { ResultStep } from '../../../components/core/result-sheet/result-sheet';
import { InviteShare } from '../../../components/invite-share/invite-share';
import { OwnerInvitePicker } from '../../../components/owners/owner-invite-picker';
import { ApiErrorService } from '../../../services/api-error.service';
import { ownedErrors } from '../../../services/http-errors.context';
import { inviteErrorCopy } from '../../../services/invite-errors';
import { InvitesService } from '../../../services/invites.service';
import { SessionService } from '../../../services/session.service';
import { UiNext } from '../../../services/ui-next.service';
import {
  CreateInviteResponse,
  INVITE_TTL_LABEL,
  InvitableDriver,
  InviteResponse,
  ListedInviteRole,
  withoutAcceptUrl,
} from '../../../types/invite.types';
import { companyRoleLabel } from '../../../utils/role-labels';
import { InvitableDrivers } from './invitable-drivers';
import { INVITE_REFUSED, InviteFailures, type InviteOpening } from './invite-failure';
import { InvitePersonDraft } from './invite-person-draft';
import { InvitePersonForm } from './invite-person-form';
import { InviteRoleOption } from './invite-role-option';
import { InviteSentScene } from './invite-sent-scene';
import { MembersIcon } from './members-icon';
import { MembersSheet } from './members-sheet';
import { OwnerInviteForm } from './owner-invite-form';
import { type OwnerInvite, OwnerInviteSend } from './owner-invite-send';

const INVITABLE_LOAD_FALLBACK = 'Não foi possível carregar os motoristas agora.';

/** Where a NEW driver is invited: the driver registration sends the invite on save. */
export const DRIVER_CREATE_ROUTE = '/motoristas/novo';

type Step = 'role' | 'manager' | 'owner' | 'ownerEmail' | 'sent';

/**
 * Where the dialog opens: the access levels, the drivers, the owner (picked or to pick), or the end,
 * for an invite that `app-team-invite` already created. `sees` tells what the person will see.
 */
export type InviteStart =
  | { step: 'role' }
  | { step: 'driver' }
  | { step: 'owner'; ownerId: string | null }
  | { step: 'sent'; invite: CreateInviteResponse; sees: ResultStep | null };

/**
 * What the "sent" step shows. Lives in this component only, and only until the sheet
 * closes: the link is a credential-like value, so it is never written to storage, never
 * logged and never left in a service cache.
 */
interface SentInvite {
  email: string;
  name: string;
  role: ListedInviteRole;
  link: string;
  companyName: string | null;
}

/**
 * "Convidar pessoa": step 1 picks the access level, step 2 is the manager form, step 3 (only
 * when the backend returned the accept link) confirms the e-mail and offers the link to copy
 * or send by WhatsApp.
 *
 * Motorista lists the company's drivers the server says can be invited now (never invited or
 * with an expired invite, no linked account — `GET /v1/invites/invitable-drivers`) and sends
 * the invite with the e-mail and name of the registration, exactly like the driver detail
 * page. A driver that does not exist yet is still registered first: the footer links to the
 * registration, which sends the invite on save.
 * The caller sees Gerenciador whenever `canInviteManager` is true — owner AND manager, who
 * hold the same invite power. Without it only Motorista is offered (defensive: the page
 * never passes `false` to a role that can open it).
 *
 * The manager submit calls the EXISTING `POST /invites`: trimmed e-mail and name, CPF and
 * phone as digits. Proprietário picks the owner, then asks for the e-mail and sends it HERE
 * (`app-owner-invite-form`, `POST /owners/{id}/access/invite`): every invite, of every role,
 * is sent and tracked in Members.
 *
 * Without `acceptUrl` in the answer (an older backend) the sheet behaves as it always did:
 * it reports `sent` and asks to be closed. With it, the sheet STAYS OPEN on the "sent" step
 * and the link is dropped the moment `open` turns false.
 */
@Component({
  selector: 'app-invite-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    AlertBanner,
    InviteShare,
    InvitableDrivers,
    InvitePersonForm,
    InviteRoleOption,
    InviteSentScene,
    MembersIcon,
    MembersSheet,
    OwnerInvitePicker,
    OwnerInviteForm,
  ],
  providers: [InvitePersonDraft, OwnerInviteSend],
  template: `
    <app-members-sheet
      [open]="open() && !scene()"
      [title]="sheetTitle()"
      [subtitle]="sheetSubtitle()"
      [showBack]="step() === 'manager' || step() === 'owner' || step() === 'ownerEmail' || drivers()"
      [backDisabled]="sending()"
      (back)="goBack()"
      (closed)="closed.emit()"
    >
      @if (step() === 'role') {
        <div class="px-4 pb-4 space-y-3" role="group" [attr.aria-label]="drivers() ? 'Motoristas' : 'Nível de acesso'">
          @if (!drivers()) {
          @if (canInviteManager()) {
            <button appInviteRoleOption data-role-option="MANAGER" icon="briefcase" [label]="managerLabel"
              description="Cuida da operação: veículos, aluguéis, motoristas, multas e vistorias."
              (click)="chooseManager()"></button>
          }
          <button appInviteRoleOption data-role-option="DRIVER" icon="car" [label]="driverLabel"
            description="Vê os próprios aluguéis e faz as vistorias do carro dele." [index]="1"
            [chosen]="driverChosen()" [attr.aria-pressed]="driverChosen()" (click)="chooseDriver()"></button>
          }
          @if (driverChosen()) {
            <app-invitable-drivers
              [createError]="createError()"
              [loading]="invitableLoading()"
              [error]="invitableError()"
              [drivers]="invitable()"
              [sendingId]="sendingDriverId()"
              (invite)="inviteDriver($event)"
            />
          }
          @if (canInviteOwner() && !drivers()) {
            <button appInviteRoleOption data-role-option="VEHICLE_OWNER" icon="key" label="Proprietário"
              description="Acompanha os carros dele, repasses e multas." [index]="2"
              (click)="chooseOwner()"></button>
          }
        </div>
      } @else if (step() === 'owner') {
        <app-owner-invite-picker class="px-4 pb-4" (picked)="pickOwner($event)" />
      } @else if (step() === 'ownerEmail') {
        @if (ownerId(); as id) {
          <app-owner-invite-form class="px-4 pb-4" [ownerId]="id" (submitted)="sendOwner($event)" />
        }
      } @else if (step() === 'sent') {
        @if (sentInvite(); as invite) {
          <div class="px-4 pb-4 space-y-4" data-invite-sent>
            <app-alert-banner variant="success">
              <p class="font-semibold break-all">Convite enviado para {{ invite.email }}.</p>
              <p class="text-xs mt-0.5 leading-relaxed">
                O e-mail já saiu e o convite vale por {{ ttlLabel }}. Se preferir, mande o link você
                mesmo.
              </p>
            </app-alert-banner>
            <app-invite-share [link]="invite.link" [companyName]="invite.companyName" />
          </div>
        }
      } @else {
        <app-invite-person-form class="px-4 pb-4" (submitted)="sendManager()" />
      }

      <div sheetFooter>
        @if (step() === 'manager') {
          <div class="px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-2">
            <button
              type="submit"
              form="invite-manager-form"
              [disabled]="person.sending()"
              [attr.aria-busy]="person.sending() ? 'true' : null"
              class="min-h-12 w-full px-5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2
                     bg-primary-500 text-white hover:bg-primary-600 shadow-sm disabled:opacity-60
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
            >
              <app-members-icon name="mail" [size]="18" />{{ person.sending() ? 'Enviando…' : 'Enviar convite' }}
            </button>
            <p class="text-xs text-fg-subtle leading-relaxed">Enviaremos um link por e-mail.</p>
          </div>
        } @else if (step() === 'sent') {
          <div class="px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <button
              type="button"
              data-invite-done
              (click)="closed.emit()"
              class="min-h-12 w-full px-5 rounded-xl text-sm font-semibold inline-flex items-center justify-center
                     bg-primary-500 text-white hover:bg-primary-600 shadow-sm
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
            >
              Concluir
            </button>
          </div>
        } @else if (driverChosen()) {
          <div class="px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <a
              data-driver-create
              [routerLink]="driverRoute"
              class="min-h-12 w-full px-5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2
                     bg-primary-500 text-white hover:bg-primary-600 shadow-sm
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
            >
              Cadastrar novo motorista<app-members-icon name="arrowR" [size]="18" />
            </a>
          </div>
        } @else {
          <div class="h-2"></div>
        }
      </div>
    </app-members-sheet>
    @if (scene(); as invite) {
      <app-invite-sent-scene [email]="invite.email" [name]="invite.name" [role]="invite.role" [link]="invite.link"
        [companyName]="invite.companyName" [sees]="sees()" (another)="another()" (closed)="closed.emit()" />
    }
  `,
})
export class InviteSheet {
  private readonly invites = inject(InvitesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly session = inject(SessionService);

  readonly open = input.required<boolean>();
  /** OWNER and MANAGER. Without it the caller sees the Motorista option alone. */
  readonly canInviteManager = input(false);
  /** OWNER and MANAGER, the roles that see Proprietários: adds the Proprietário option. */
  readonly canInviteOwner = input(false);
  /** Opened from a link (old Convites, an owner's detail): the step to start on. */
  readonly start = input<InviteStart | null>(null);
  /** `STAFF_ACCESS` on: who to invite is chosen in `app-team-invite`, and Back returns there. */
  readonly team = input(false);
  readonly choose = output<void>();
  readonly closed = output<void>();
  /** The invite as the list stores it: the one-time link is NOT in this payload. */
  readonly sent = output<InviteResponse>();
  /**
   * An EXPIRED driver invite resent by id from the Motorista list (the e-mail it went to).
   * Resending reuses the row, so the Members list gets no orphan "Expirado" next to a new one.
   */
  readonly resent = output<string>();

  /** An invite was sent with the person already elsewhere: who it went to, without the link. */
  readonly late = output<string>();

  /** Moves at each opening and closing. */
  private openings = 0;
  protected readonly step = signal<Step>('role');
  /** The owner picked (or preselected by the link) for the owner e-mail step. */
  protected readonly ownerId = signal<string | null>(null);
  protected readonly driverChosen = signal(false);
  /** The manager being written. It is of the sheet: Back and closing lose nothing of what was typed. */
  protected readonly person = inject(InvitePersonDraft);
  private readonly failures = new InviteFailures();
  private readonly ownerInvite = inject(OwnerInviteSend);
  protected readonly createError = signal<string | null>(null);
  protected readonly sentInvite = signal<SentInvite | null>(null);
  protected readonly invitable = signal<InvitableDriver[]>([]);
  protected readonly invitableLoading = signal(false);
  protected readonly invitableError = signal<string | null>(null);
  protected readonly sendingDriverId = signal<string | null>(null);
  /** An invite of any kind is on its way: Back waits, so that its answer finds this step. */
  protected readonly sending = computed(
    () => this.person.sending() || this.sendingDriverId() !== null || this.ownerInvite.sending(),
  );
  protected readonly ttlLabel = INVITE_TTL_LABEL;
  private readonly next = inject(UiNext).on;
  /** New look: "Convite enviado" takes the whole screen (board `LuxoConvite`). */
  readonly scene = computed(() => (this.next() && this.open() ? this.sentInvite() : null));
  protected readonly sees = computed(() => {
    const start = this.start();
    return start?.step === 'sent' ? start.sees : null;
  });

  /** Only the drivers: the choice of who to invite was made before this sheet. */
  protected readonly drivers = computed(() => this.team() && this.step() === 'role');
  protected readonly managerLabel = companyRoleLabel('MANAGER');
  protected readonly sheetTitle = computed(() => {
    switch (this.step()) {
      case 'sent':
        return 'Convite enviado';
      case 'manager':
        return 'Convidar ' + this.managerLabel.toLowerCase();
      case 'owner':
      case 'ownerEmail':
        return 'Convidar proprietário';
      default:
        return this.drivers() ? 'Convidar motorista' : 'Quem você quer convidar?';
    }
  });
  protected readonly sheetSubtitle = computed(() => {
    switch (this.step()) {
      case 'sent':
        return 'Copie o link ou envie pelo WhatsApp.';
      case 'manager':
        return 'Os dados são conferidos quando a pessoa aceitar.';
      case 'owner':
        return 'Escolha quem vai receber o convite.';
      case 'ownerEmail':
        return 'Confira o e-mail e envie. Ele aparece em Membros até aceitar.';
      default:
        return this.drivers()
          ? 'Ele vê os próprios aluguéis e faz as vistorias do carro dele.'
          : 'Escolha o nível de acesso da pessoa.';
    }
  });
  protected readonly driverLabel = companyRoleLabel('DRIVER');
  protected readonly driverRoute = DRIVER_CREATE_ROUTE;

  constructor() {
    // Every opening starts at step 1. A caller with a single option has it pre-chosen.
    effect(() => {
      this.openings++;
      if (!this.open()) {
        // Closing is what drops the link: nothing on this component outlives the sheet.
        this.sentInvite.set(null);
        return;
      }
      this.step.set('role');
      this.driverChosen.set(false);
      this.createError.set(null);
      this.ownerInvite.error.set(null);
      untracked(() => this.person.forgetRefusal());
      // Tracked: a link that arrives while the sheet is open moves it to its step.
      const start = this.start();
      if (start?.step === 'sent') return untracked(() => this.onCreated(start.invite));
      if (start?.step === 'driver') return untracked(() => this.chooseDriver());
      if (start?.step === 'owner' && untracked(() => this.canInviteOwner())) {
        this.ownerId.set(start.ownerId);
        this.step.set(start.ownerId ? 'ownerEmail' : 'owner');
        return;
      }
      // A caller with a single option has it pre-chosen, and its list loads at once.
      if (!this.canInviteManager()) untracked(() => this.chooseDriver());
    });
  }

  protected chooseDriver(): void {
    this.driverChosen.set(true);
    this.createError.set(null);
    this.loadInvitableDrivers();
  }

  /** Only the latest read counts: tapping Motorista again drops the request in flight. */
  private invitableRequest: Subscription | null = null;

  private loadInvitableDrivers(): void {
    this.invitableRequest?.unsubscribe();
    this.invitableLoading.set(true);
    this.invitableError.set(null);
    this.invitableRequest = this.invites.invitableDrivers().subscribe({
      next: (list) => {
        this.invitable.set(list);
        this.invitableLoading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.invitable.set([]);
        this.invitableLoading.set(false);
        this.invitableError.set(this.apiErrors.messageFor(err, INVITABLE_LOAD_FALLBACK));
      },
    });
  }

  /**
   * Never invited (or a cancelled / accepted-then-removed invite): a NEW invite, same call as
   * the driver detail page — the e-mail is the registration's contact e-mail (the accept links
   * the driver by it), never one typed apart.
   *
   * Expired: the SAME invite is resent by id (`POST /v1/invites/resend/{id}`), exactly what
   * the Members list does for an expired row. Creating a new one instead would leave the old
   * EXPIRED row in the list, inflate the expired count and later answer 409 on its resend.
   */
  protected inviteDriver(driver: InvitableDriver): void {
    const email = driver.email?.trim();
    if (!email || this.sendingDriverId() !== null) return;
    this.createError.set(null);
    this.sendingDriverId.set(driver.id);
    const opening = this.opening(driver.name || email);
    const watch = this.failures.watch(opening);

    const expiredId = driver.lastInviteStatus === 'EXPIRED' ? driver.lastInviteId : null;
    if (expiredId) {
      this.invites.resend(expiredId, ownedErrors()).subscribe({
        next: (response) => {
          this.sendingDriverId.set(null);
          if (watch.sent()) return;
          if (!opening.current()) return this.onLate(opening, 'DRIVER');
          this.onResent({ email, name: driver.name }, response?.acceptUrl);
        },
        error: (err: HttpErrorResponse) => {
          this.sendingDriverId.set(null);
          if (watch.failed(err)) return;
          const specific = this.failures.lost(err) ?? inviteErrorCopy(err, 'manage');
          if (specific) {
            this.apiErrors.claim(err);
            this.createError.set(specific);
            return;
          }
          // 400 from the resend ceiling carries the server sentence, which names the limit.
          this.createError.set(this.apiErrors.messageFor(err, INVITE_REFUSED));
        },
      });
      return;
    }

    this.invites.create({ email, role: 'DRIVER', name: driver.name }, ownedErrors()).subscribe({
      next: (invite) => {
        this.sendingDriverId.set(null);
        if (!watch.sent()) this.onCreated(invite, opening);
      },
      error: (err: HttpErrorResponse) => {
        this.sendingDriverId.set(null);
        if (watch.failed(err)) return;
        // The server's own text: a creation 409 names its cause (pending invite / member).
        this.createError.set(this.failures.lost(err) ?? this.apiErrors.messageFor(err, INVITE_REFUSED));
      },
    });
  }

  private onResent({ email, name }: { email: string; name: string }, acceptUrl: string | null | undefined): void {
    const link = acceptUrl?.trim();
    if (link) {
      const company = this.session.getItem('selectedCompanyName')?.trim();
      this.sentInvite.set({ email, name, role: 'DRIVER', link, companyName: company || null });
      // New look: the form leaves as it was, under the scene.
      if (!this.next()) this.step.set('sent');
      this.resent.emit(email);
      return;
    }
    this.resent.emit(email);
    this.step.set('role');
    this.driverChosen.set(false);
    this.closed.emit();
  }

  /** Taken at a send, so that its answer never lands on another opening or on another screen. */
  private opening(who: string): InviteOpening {
    const screen = () => [this.openings, this.step(), this.driverChosen(), this.ownerId()].join();
    const mine = screen();
    return {
      who,
      current: () => this.open() && screen() === mine,
      replaced: () => this.open() && screen() !== mine,
    };
  }

  /** The person is elsewhere: only a toast. A list of drivers on screen still offers who was invited. */
  private onLate(opening: InviteOpening, role: ListedInviteRole): void {
    if (role === 'DRIVER' && this.open() && this.driverChosen()) this.loadInvitableDrivers();
    this.late.emit(opening.who);
  }

  /** Every path (manager form, driver list, owner e-mail) ends here once the invite exists. */
  private onCreated(invite: CreateInviteResponse, opening?: InviteOpening): void {
    if (opening && !opening.current()) return this.onLate(opening, invite.role);
    const link = invite.acceptUrl?.trim();
    const stored = withoutAcceptUrl(invite);
    if (link) {
      const company = this.session.getItem('selectedCompanyName')?.trim();
      const name = (invite.name ?? invite.vehicleOwnerName ?? '').trim();
      this.sentInvite.set({ email: invite.email, name, role: invite.role, link, companyName: company || null });
      if (!this.next()) this.step.set('sent');
      this.sent.emit(stored);
      return;
    }
    // No link in the answer: the e-mail was the only channel, so there is nothing to show.
    this.step.set('role');
    this.driverChosen.set(false);
    this.sent.emit(stored);
    this.closed.emit();
  }

  /** "Convidar outra pessoa": back to the access levels, without the link that was on screen. */
  protected another(): void {
    this.sentInvite.set(null);
    if (this.team()) return this.choose.emit();
    this.driverChosen.set(false);
    this.step.set('role');
    if (!this.canInviteManager()) this.chooseDriver();
  }

  protected sendManager(): void {
    const opening = this.opening(this.person.name());
    this.person.send(null, false, {
      opening,
      created: (invite) => this.onCreated(invite, opening),
    });
  }

  protected chooseManager(): void {
    if (!this.canInviteManager()) return;
    this.driverChosen.set(false);
    this.step.set('manager');
  }

  protected chooseOwner(): void {
    if (!this.canInviteOwner()) return;
    this.driverChosen.set(false);
    this.step.set('owner');
  }

  /** The e-mail and the send happen right here, in the same sheet: nothing navigates away. */
  protected pickOwner(ownerId: string): void {
    this.ownerInvite.error.set(null);
    this.ownerId.set(ownerId);
    this.step.set('ownerEmail');
  }

  protected sendOwner(invite: OwnerInvite): void {
    const opening = this.opening(invite.name || invite.email);
    this.ownerInvite.send(invite, {
      opening,
      created: (created) => this.onCreated(created, opening),
    });
  }

  /** E-mail step → owner list → access levels. */
  protected goBack(): void {
    if (this.step() === 'ownerEmail') this.step.set('owner');
    else if (this.team()) this.choose.emit();
    else this.step.set('role');
  }
}
