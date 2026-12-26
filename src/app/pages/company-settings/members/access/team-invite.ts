import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { BottomSheet } from '../../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../../components/core/button/button';
import { Icon } from '../../../../components/core/icon/icon';
import { LayoutStore } from '../../../../components/core/layouts/layout.store';
import { InviteShareService } from '../../../../services/invite-share.service';
import { UiNext } from '../../../../services/ui-next.service';
import type { CreateInviteResponse, ListedInviteRole } from '../../../../types/invite.types';
import type { GivenAccess } from '../../../../types/staff-access-options.types';
import { formatPersonName } from '../../../../utils/display-format';
import { InvitePersonDraft } from '../invite-person-draft';
import { InvitePersonForm } from '../invite-person-form';
import type { InviteStart } from '../invite-sheet';
import type { MemberRow } from '../members.model';
import { AccessAreas } from './access-areas';
import { AccessCatalog } from './access-catalog';
import { AccessDraft } from './access-draft';
import { CAPTION, COLUMN_END, WAITING, startLook } from './access-look';
import { AccessNameCard } from './access-name-card';
import { AccessProblem } from './access-problem';
import { accessRights } from './access-rights';
import { accessSentence } from './access-set';
import { InvitePreview } from './invite-preview';
import { FROM_ZERO, RoleChoice } from './role-choice';

type Step = 'who' | 'access' | 'person' | 'arrival';

/** How the invite introduces each role, after "você entra como". */
const ENTERS: Readonly<Record<Exclude<ListedInviteRole, 'STAFF'>, string>> = {
  MANAGER: 'Gerenciador e faz tudo, menos a assinatura.',
  DRIVER: 'Motorista e acompanha o seu aluguel.',
  VEHICLE_OWNER: 'Proprietário e acompanha os seus carros.',
};

/**
 * The invite with `STAFF_ACCESS` on: who the person will be, what they may do, who they are and how
 * the invite arrives. On a computer the preview stays beside the steps, so the last one is not
 * needed. Drivers and vehicle owners are invited where they always were (`app-invite-sheet`), which
 * also shows the end of every invite.
 */
@Component({
  selector: 'app-team-invite',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AccessAreas,
    AccessNameCard,
    AccessProblem,
    BottomSheet,
    Button,
    Icon,
    InvitePersonForm,
    InvitePreview,
    NgTemplateOutlet,
    RoleChoice,
  ],
  providers: [AccessCatalog, InvitePersonDraft],
  template: `
    <app-bottom-sheet
      [title]="title()"
      [subtitle]="step() === 'person' ? 'A pessoa confere ao aceitar. * obrigatório' : null"
      [size]="wide() ? (step() === 'access' ? 'panel' : 'wide') : 'md'"
      [busy]="sending()"
      (closed)="closed.emit()"
    >
      <div sheetLead class="contents">
        @if (step() !== 'who') {
          <button
            type="button"
            class="press grid size-11 shrink-0 place-items-center rounded-full bg-surface-strong text-fg
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            aria-label="Voltar"
            data-team-back
            [disabled]="sending()"
            (click)="goBack()"
          >
            <app-icon name="chevron-left" [size]="20" />
          </button>
        }
      </div>
      @if (wide()) {
        <p sheetTools [class]="caption" data-team-caption>
          {{ step() === 'access' ? 'Resumo do acesso' : arrivalTitle }}
        </p>
      }
      <div
        #body
        tabindex="-1"
        role="group"
        class="grid scroll-mt-4 focus:outline-none"
        [class]="wide() ? 'grid-cols-[minmax(0,1fr)_18rem] gap-6' : 'gap-3'"
        [attr.aria-label]="title()"
        [attr.data-team-step]="step()"
      >
        <div class="flex min-w-0 flex-col gap-3 empty:hidden" data-team-main>
          @switch (step()) {
            @case ('who') {
              <app-role-choice
                legend="Perfil da pessoa"
                [(role)]="role"
                [start]="start()"
                (startChange)="picked.set($event)"
                [options]="catalog.options()"
              />
              @if (role() === 'STAFF' && !catalog.options()) {
                <app-access-problem />
              }
            }
            @case ('access') {
              @if (draft(); as current) {
                @if (!wide()) {
                  <app-access-name-card [draft]="current" />
                }
                <app-access-areas [draft]="current" editable [wide]="wide()" />
                @if (!wide()) {
                  <p class="px-4 text-sm text-fg-muted">{{ never }}</p>
                }
              }
            }
            @case ('person') {
              <app-invite-person-form team [access]="access()" (submitted)="advance()" />
              @if (known(); as member) {
                <button
                  appButton="neutral"
                  full
                  type="button"
                  data-existing-member
                  (click)="existing.emit(member)"
                >
                  Trocar acesso
                </button>
              }
            }
          }
          @if (wide() && step() !== 'access') {
            <div [class]="columnEnd"><ng-container [ngTemplateOutlet]="go" /></div>
          }
        </div>
        @if (wide() && step() === 'access') {
          <div class="flex flex-col gap-3" data-team-summary>
            @if (draft(); as current) {
              <app-access-name-card [draft]="current" />
            }
            <div [class]="columnEnd">
              <p class="mb-3 flex gap-2 px-2 text-sm text-fg-muted">
                <app-icon name="shield" [size]="20" class="shrink-0" />{{ never }}
              </p>
              <ng-container [ngTemplateOutlet]="go" />
            </div>
          </div>
        } @else if (wide() || step() === 'arrival') {
          <app-invite-preview
            [company]="companyName()"
            [line]="arrives()"
            [email]="person.email()"
            [(whatsApp)]="whatsApp"
          />
        }
      </div>
      @if (!wide()) {
        <div sheetFooter class="pt-3"><ng-container [ngTemplateOutlet]="go" /></div>
      }
    </app-bottom-sheet>

    <ng-template #go>
      <button
        [appButton]="blocked() ? 'neutral' : 'primary'"
        full
        type="button"
        data-team-next
        [class]="blocked() ? waiting : ''"
        [phase]="sending() ? 'busy' : 'idle'"
        [disabled]="!!blocked()"
        (click)="advance()"
      >
        {{ blocked() || (sends() ? 'Enviar convite' : 'Continuar') }}
      </button>
    </ng-template>
  `,
})
export class TeamInvite implements OnInit {
  protected readonly catalog = inject(AccessCatalog);
  private readonly share = inject(InviteShareService);
  private readonly injector = inject(Injector);
  private readonly isMobile = inject(LayoutStore).isMobile;
  private readonly next = inject(UiNext).on;

  readonly companyName = input<string | null>(null);
  /** The people of the company, to offer the change of access to who is already in. */
  readonly members = input<readonly MemberRow[]>([]);
  readonly callerRole = input<string | null>(null);

  readonly closed = output<void>();
  /** The rest is in `app-invite-sheet`: the drivers, the owners and the end of an invite. */
  readonly handOff = output<InviteStart>();
  readonly existing = output<MemberRow>();

  protected readonly never = 'Assinatura, membros e integrações não podem ser liberados aqui.';
  protected readonly arrivalTitle = 'Assim o convite chega';
  protected readonly caption = CAPTION;
  protected readonly columnEnd = COLUMN_END;
  protected readonly waiting = WAITING;
  protected readonly step = signal<Step>('who');
  protected readonly role = signal<ListedInviteRole | null>('STAFF');
  protected readonly picked = signal<string | null>(null);
  protected readonly start = computed(
    () => this.picked() ?? this.catalog.options()?.startingPoints[0]?.name ?? FROM_ZERO,
  );
  protected readonly whatsApp = signal(true);
  /** Two columns, as drawn for the computer. The old look has no window that wide. */
  protected readonly wide = computed(() => !this.isMobile() && this.next());

  /** Rebuilt only when the starting point changes: Back and forth keeps what was marked. */
  protected readonly draft = computed(() => {
    const options = this.catalog.options();
    if (!options) return null;
    const from = options.startingPoints.find((point) => point.name === this.start());
    return new AccessDraft(options, from ?? null);
  });
  protected readonly access = signal<GivenAccess | null>(null);

  protected readonly person = inject(InvitePersonDraft);
  protected readonly sending = this.person.sending;
  private readonly nameCard = viewChild(AccessNameCard);
  private readonly body = viewChild.required<ElementRef<HTMLElement>>('body');

  protected readonly title = computed(() => {
    switch (this.step()) {
      case 'who':
        return 'Quem você quer convidar?';
      case 'access':
        return 'O que essa pessoa pode fazer?';
      case 'arrival':
        return this.arrivalTitle;
      default:
        return this.role() === 'MANAGER'
          ? 'Quem vai gerenciar?'
          : (startLook(this.access()?.accessName ?? '').ask ?? 'Quem vai entrar?');
    }
  });

  protected readonly sends = computed(
    () => this.step() === 'arrival' || (this.step() === 'person' && this.wide()),
  );
  /** Why the button waits. Empty = it can go on. */
  protected readonly blocked = computed(() => {
    if (this.step() === 'who' && this.role() === 'STAFF' && !this.catalog.options()) {
      return 'Esperando as permissões';
    }
    return this.step() === 'access' && this.draft()?.empty() ? 'Libere ao menos uma área' : '';
  });

  private readonly sentence = computed(() => {
    const draft = this.draft();
    return draft ? accessSentence(draft.permissions, draft.set()) : '';
  });
  protected readonly arrives = computed(() => {
    const role = this.role();
    const first = formatPersonName(this.person.name()).split(' ')[0];
    const enters = first ? `${first}, você entra como ` : 'Você entra como ';
    if (role !== 'STAFF') return enters + ENTERS[role ?? 'MANAGER'];
    const name = this.draft()?.name().trim() || 'parte da equipe';
    return `${enters}${name}: ${this.sentence()}.`;
  });

  /** The person behind the e-mail that the server refused, when their access can be changed. */
  protected readonly known = computed(() => {
    const email = this.person.alreadyMember()?.toLowerCase();
    if (!email) return null;
    const member = this.members().find((m) => m.email.toLowerCase() === email);
    if (!member) return null;
    const { edit, swap } = accessRights(member, this.callerRole());
    return edit || swap ? member : null;
  });

  ngOnInit(): void {
    this.catalog.load();
  }

  protected goBack(): void {
    if (this.step() === 'arrival') this.go('person');
    else if (this.step() === 'person' && this.role() === 'STAFF') this.go('access');
    else this.go('who');
  }

  protected advance(): void {
    if (this.blocked()) return;
    switch (this.step()) {
      case 'who':
        return this.leaveWho();
      case 'access': {
        const given = this.draft()?.given() ?? null;
        if (!given) return this.nameCard()?.focusName();
        this.access.set(given);
        return this.go('person');
      }
      case 'person':
        if (this.wide()) return this.send();
        if (this.person.check()) this.go('arrival');
        return;
      case 'arrival':
        return this.send();
    }
  }

  /** A second tap finds the first send on its way (`InvitePersonDraft`). */
  private send(): void {
    this.person.send(this.access(), true, {
      created: (invite) => this.onCreated(invite),
      failed: () => this.step.set('person'),
    });
  }

  private leaveWho(): void {
    switch (this.role()) {
      case 'DRIVER':
        return this.handOff.emit({ step: 'driver' });
      case 'VEHICLE_OWNER':
        return this.handOff.emit({ step: 'owner', ownerId: null });
      case 'MANAGER':
        this.access.set(null);
        return this.go('person');
      case 'STAFF':
        return this.go('access');
    }
  }

  private onCreated(invite: CreateInviteResponse): void {
    const access = this.access();
    const link = invite.acceptUrl?.trim();
    // Refused by the browser is not a problem: the next screen has the same button.
    if (link && this.whatsApp()) this.share.openWhatsApp(link, this.companyName());
    this.handOff.emit({
      step: 'sent',
      invite,
      sees: access && {
        icon: 'shield',
        title: `Entra como ${access.accessName}`,
        detail: this.sentence().charAt(0).toUpperCase() + this.sentence().slice(1),
      },
    });
  }

  /** The new step starts at the top and is announced by its title. */
  private go(step: Step): void {
    this.step.set(step);
    afterNextRender(() => this.body().nativeElement.focus(), { injector: this.injector });
  }
}
