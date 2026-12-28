import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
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
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { AlertBanner } from '../../../../components/alert-banner/alert-banner';
import { BannerInView } from '../../../../components/alert-banner/banner-in-view';
import { ActionsMenu } from '../../../../components/core/actions-menu/actions-menu';
import { BottomSheet } from '../../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../../components/core/button/button';
import { Icon } from '../../../../components/core/icon/icon';
import { Initials } from '../../../../components/core/initials/initials';
import { LayoutStore } from '../../../../components/core/layouts/layout.store';
import { DataListMenuItem } from '../../../../components/lists/data-list/data-list-menu-item';
import { PersonNamePipe } from '../../../../pipes/person-name.pipe';
import { ApiErrorService } from '../../../../services/api-error.service';
import { CompanyMembersService } from '../../../../services/company-members.service';
import { NotificationService } from '../../../../services/notification.service';
import { isAnswerLost } from '../../../../services/record-write';
import { UiNext } from '../../../../services/ui-next.service';
import type { ListedInviteRole } from '../../../../types/invite.types';
import type {
  AccessOptions,
  ChangeMemberAccessRequest,
  GivenAccess,
} from '../../../../types/staff-access-options.types';
import { formatPersonName } from '../../../../utils/display-format';
import { PersonHistory } from '../../history/person-history';
import type { MemberRow } from '../members.model';
import { AccessAreas } from './access-areas';
import { AccessCatalog } from './access-catalog';
import { AccessChanges } from './access-changes';
import { AccessCount } from './access-count';
import { AccessDraft } from './access-draft';
import { CAPTION, COLUMN_END, PAPER, PAPER_SOFT, WAITING } from './access-look';
import { AccessNameCard } from './access-name-card';
import { AccessProblem } from './access-problem';
import { accessRights } from './access-rights';
import { changesBetween, fullAccess } from './access-set';
import { FROM_ZERO, RoleChoice } from './role-choice';

/** `access` edits the set, `swap` moves between Gerenciador and Equipe, `review` confirms on a phone. */
export type PersonStep = 'view' | 'access' | 'review' | 'swap';

/**
 * The page of a person who runs the company: what they may do and, for who may change it, the
 * permissions and the role, without a new invite. It lives in a sheet, like the rest of Membros.
 */
@Component({
  selector: 'app-person-access',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AccessAreas,
    AccessChanges,
    AccessCount,
    AccessNameCard,
    AccessProblem,
    ActionsMenu,
    AlertBanner,
    BannerInView,
    BottomSheet,
    Button,
    DataListMenuItem,
    DatePipe,
    Icon,
    Initials,
    NgTemplateOutlet,
    PersonHistory,
    PersonNamePipe,
    RoleChoice,
  ],
  providers: [AccessCatalog],
  templateUrl: './person-access.html',
})
export class PersonAccess implements OnInit {
  protected readonly catalog = inject(AccessCatalog);
  private readonly members = inject(CompanyMembersService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isMobile = inject(LayoutStore).isMobile;
  private readonly next = inject(UiNext).on;

  readonly row = input.required<MemberRow>();
  readonly callerRole = input.required<string | null>();
  /** Where the sheet opens: a menu item goes straight to what it says. */
  readonly start = input<PersonStep>('view');

  readonly closed = output<void>();
  readonly remove = output<MemberRow>();

  protected readonly step = linkedSignal<PersonStep>(() => this.start());
  protected readonly target = signal<ListedInviteRole | null>(null);
  protected readonly from = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);

  protected readonly paper = PAPER;
  protected readonly soft = PAPER_SOFT;
  protected readonly never = 'Assinatura, membros e integrações não podem ser liberados aqui.';
  protected readonly caption = CAPTION;
  protected readonly columnEnd = COLUMN_END;
  protected readonly waiting = WAITING;
  protected readonly wide = computed(() => !this.isMobile() && this.next());
  /** The summary beside the areas, with the button at the end of it. */
  protected readonly summary = computed(
    () => this.wide() && this.step() === 'access' && this.draft() !== null,
  );
  protected readonly rights = computed(() => accessRights(this.row(), this.callerRole()));
  protected readonly hasMenu = computed(
    () => this.rights().edit || this.rights().swap || this.row().canRemove,
  );
  protected readonly isStaff = computed(() => this.row().role === 'STAFF');
  protected readonly firstName = computed(() => formatPersonName(this.row().name).split(' ')[0]);

  /** What the person has now. A manager has the most of each key. */
  protected readonly current = computed(() => {
    const options = this.catalog.options();
    return options && this.ofPerson(options);
  });
  /**
   * Where the edition began: `point: null` is what the person has today, `FROM_ZERO` is nothing, and
   * the rest is a starting point. A new object begins again.
   */
  private readonly begin = signal<{ readonly point: string | null } | null>(null);
  private readonly fromSwap = computed(() => (this.begin()?.point ?? null) !== null);
  /** The set being put together. The list re-reads itself, and that never undoes what was marked. */
  protected readonly draft = computed(() => {
    const [options, begin] = [this.catalog.options(), this.begin()];
    if (!options || !begin) return null;
    if (begin.point === null) return untracked(() => this.ofPerson(options));
    const point = options.startingPoints.find(({ name }) => name === begin.point);
    return new AccessDraft(options, point ?? null);
  });

  private readonly body = viewChild.required<ElementRef<HTMLElement>>('body');
  private readonly nameCard = viewChild(AccessNameCard);

  /** Against what the person has today, also when the edition began from a starting point. */
  protected readonly changes = computed(() => {
    const [now, draft] = [this.current(), this.draft()];
    if (!now || !draft) return [];
    if (this.isStaff()) {
      if (!this.fromSwap()) return draft.changes();
      // "Do zero" begins without a name: that is still to be filled, not a change to show.
      return now.source ? draft.changesFrom(now.source).filter(({ to }) => to !== '') : [];
    }
    return changesBetween(draft.permissions, now.set(), draft.set());
  });

  protected readonly title = computed(() => {
    switch (this.step()) {
      case 'view':
        return formatPersonName(this.row().name);
      case 'access':
        return `O que ${this.firstName()} pode fazer?`;
      case 'review':
        return 'Confira o que muda';
      case 'swap':
        return 'Trocar o perfil';
    }
  });
  protected readonly subtitle = computed(() => {
    if (this.step() === 'review') return `Vale no próximo clique de ${this.firstName()}.`;
    if (this.step() !== 'swap') return null;
    return `${this.firstName()} é ${this.isStaff() ? 'da equipe' : 'gerenciador'} hoje.`;
  });

  /** The words of the button, and whether it waits. */
  protected readonly action = computed<{ label: string; off: boolean }>(() => {
    switch (this.step()) {
      case 'access':
        if (this.draft()?.empty()) return { label: 'Libere ao menos uma área', off: true };
        if (this.isStaff() && this.changes().length === 0) {
          return { label: 'Nada mudou ainda', off: true };
        }
        return { label: this.wide() ? 'Salvar permissões' : 'Continuar', off: false };
      case 'review':
        return { label: 'Salvar permissões', off: false };
      default:
        return this.swapAction();
    }
  });

  ngOnInit(): void {
    this.catalog.load();
    if (this.start() === 'swap') this.openSwap();
    if (this.start() === 'access') this.openAccess();
  }

  protected openSwap(): void {
    this.target.set(null);
    this.from.set(null);
    this.go('swap');
  }

  protected openAccess(): void {
    this.begin.set({ point: null });
    this.go('access');
  }

  private ofPerson(options: AccessOptions): AccessDraft {
    const { permissions, roleLabel } = this.row();
    return new AccessDraft(options, {
      name: roleLabel,
      permissions: this.isStaff() ? (permissions ?? {}) : fullAccess(options.permissions),
    });
  }

  protected goBack(): void {
    this.saveError.set(null);
    if (this.step() === 'review') return this.go('access');
    const back = this.step() === 'access' && this.fromSwap() ? 'swap' : 'view';
    this.begin.set(null);
    this.go(back);
  }

  protected advance(): void {
    if (this.saving() || this.action().off) return;
    if (this.step() === 'swap') return this.leaveSwap();
    const given = this.draft()?.given() ?? null;
    if (!given) return this.nameCard()?.focusName();
    if (this.step() === 'access' && !this.wide()) return this.go('review');
    this.save({ role: 'STAFF', ...given }, given);
  }

  private swapAction(): { label: string; off: boolean } {
    const target = this.target();
    if (!target) return { label: 'Escolha o novo perfil', off: true };
    if (target === 'MANAGER' && !this.isStaff()) {
      return { label: 'Este já é o perfil de hoje', off: true };
    }
    if (target === 'MANAGER') return { label: 'Trocar para Gerenciador', off: false };
    if (this.from() === null) return { label: 'Escolha por onde começar', off: true };
    return { label: 'Continuar', off: false };
  }

  private leaveSwap(): void {
    if (this.target() === 'MANAGER') return this.save({ role: 'MANAGER' }, null);
    this.begin.set({ point: this.from() ?? FROM_ZERO });
    this.go('access');
  }

  private save(body: ChangeMemberAccessRequest, given: GivenAccess | null): void {
    this.saving.set(true);
    this.saveError.set(null);
    const name = this.firstName();
    const swapped = given && this.isStaff() ? null : (given?.accessName ?? 'Gerenciador');
    this.members
      .changeAccess(this.row().id, body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (listed) => {
          this.saving.set(false);
          const done = swapped ? `${name} agora é ${swapped}` : `Permissões de ${name} salvas`;
          if (!listed) {
            // The page would show the old set as if it were the new one.
            this.notifications.warning(`${done}, mas a lista não atualizou. Recarregue a página.`);
            this.closed.emit();
            return;
          }
          this.notifications.success(done);
          this.begin.set(null);
          this.go('view');
        },
        error: (error: HttpErrorResponse) => this.refused(error),
      });
  }

  /** Without an answer the change may be done: reads the list again, and says what is not known. */
  private refused(error: HttpErrorResponse): void {
    const reason = this.apiErrors.messageFor(error, 'Não foi possível salvar as permissões agora.');
    if (!isAnswerLost(error)) return this.fail(reason);
    this.members
      .readAgain()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((listed) =>
        this.fail(
          'Não recebemos a resposta do servidor. A mudança pode ter sido salva. ' +
            (listed
              ? 'Volte e confira o acesso antes de repetir.'
              : 'Recarregue a página e confira antes de repetir.'),
        ),
      );
  }

  private fail(message: string): void {
    this.saving.set(false);
    this.saveError.set(message);
  }

  /** The new step starts at the top and is announced by its title. */
  private go(step: PersonStep): void {
    this.step.set(step);
    afterNextRender(() => this.body().nativeElement.focus(), { injector: this.injector });
  }
}
