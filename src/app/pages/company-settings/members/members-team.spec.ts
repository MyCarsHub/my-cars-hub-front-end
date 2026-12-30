import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, type Observable, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stubMedia } from '../../../components/core/bottom-sheet/sheet.testing';
import { DockStore } from '../../../components/core/dock/dock.store';
import { LayoutStore } from '../../../components/core/layouts/layout.store';
import { CompanyMembersService } from '../../../services/company-members.service';
import { FeatureFlagsService } from '../../../services/feature-flags.service';
import { InviteShareService } from '../../../services/invite-share.service';
import { InvitesService } from '../../../services/invites.service';
import { NotificationService } from '../../../services/notification.service';
import { OwnerAccessService } from '../../../services/owner-access.service';
import { OwnersService } from '../../../services/owners.service';
import { SessionService } from '../../../services/session.service';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import type { CompanyMemberResponse } from '../../../types/company-member.types';
import type { InvitableDriver, InviteResponse } from '../../../types/invite.types';
import { ACCESS_OPTIONS } from './access/access-options.testing';
import { CompanyMembers } from './members';
import { LAST_OWNER_LOCKED, ROLE_CHANGE_NOTE } from './members.model';

const [financeiro] = ACCESS_OPTIONS.startingPoints;
const since = '2026-03-02T12:00:00Z';
const roster: CompanyMemberResponse[] = [
  {
    userId: 'o1',
    name: 'Dona Exemplo',
    email: 'dona@exemplo.test',
    role: 'OWNER',
    memberSince: since,
  },
  {
    userId: 'g1',
    name: 'Gabi Exemplo',
    email: 'gabi@exemplo.test',
    role: 'MANAGER',
    memberSince: since,
  },
  {
    userId: 's1',
    name: 'Fina Exemplo',
    email: 'fina@exemplo.test',
    role: 'STAFF',
    memberSince: since,
    access: { name: 'Contas do mês', permissions: financeiro.permissions },
  },
  {
    userId: 'd1',
    name: 'Moto Exemplo',
    email: 'moto@exemplo.test',
    role: 'DRIVER',
    memberSince: since,
  },
];

/** Membros with the accesses of the team, key on and key off. The rest is in `members.spec.ts`. */
describe('Membros: the accesses of the team', () => {
  const invitableDrivers = vi.fn((): Observable<InvitableDriver[]> => of([]));
  const success = vi.fn();
  const listInvites = vi.fn(() => of([]));
  const create = vi.fn((body: object): Observable<object> =>
    of({ ...body, id: 'i1', status: 'PENDING', acceptUrl: 'https://exemplo.test/c' }),
  );
  beforeEach(() => {
    stubMedia('(prefers-reduced-motion: reduce)');
    [invitableDrivers, success, listInvites, create].forEach((fn) => fn.mockClear());
  });
  afterEach(() => vi.unstubAllGlobals());

  async function render({
    on = true,
    mobile = true,
    people = roster,
    invites = [] as InviteResponse[],
    query = {} as Record<string, string>,
    membersLoaded = signal(true),
    membersLoading = signal(false),
  } = {}) {
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        provideRouter([]),
        { provide: LayoutStore, useValue: { isMobile: signal(mobile) } },
        { provide: FeatureFlagsService, useValue: { staffAccess: signal(on) } },
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: of(convertToParamMap(query)) },
        },
        { provide: OwnersService, useValue: { list: () => of([]) } },
        { provide: OwnerAccessService, useValue: {} },
        {
          provide: CompanyMembersService,
          useValue: {
            members: signal(people),
            loading: membersLoading,
            loaded: membersLoaded,
            list: () => of(people),
            accessOptions: () => of(ACCESS_OPTIONS),
          },
        },
        {
          provide: InvitesService,
          useValue: {
            invites: signal(invites),
            loading: signal(false),
            loaded: signal(true),
            list: listInvites,
            invitableDrivers,
            create,
          },
        },
        {
          provide: SessionService,
          useValue: {
            getItem: (key: string) => (key === 'selectedCompanyName' ? 'Empresa Exemplo' : null),
            getUserId: () => 'o1',
            getCompanyRoleFromToken: () => 'OWNER',
          },
        },
        {
          provide: InviteShareService,
          useValue: {
            openWhatsApp: () => true,
            whatsAppUrl: () => '#',
            canNativeShare: () => false,
          },
        },
        { provide: NotificationService, useValue: { success, error: vi.fn(), info: vi.fn() } },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(CompanyMembers);
    await settle(f);
    return { f, root: f.nativeElement as HTMLElement };
  }

  /** The sheets are downloaded: the block needs a turn to arrive. */
  async function settle(f: ComponentFixture<CompanyMembers>): Promise<void> {
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
  }
  async function click(f: ComponentFixture<CompanyMembers>, target: Element | null | undefined) {
    if (!(target instanceof HTMLElement)) throw new Error('nothing to click');
    target.click();
    await settle(f);
  }
  const rowOf = (root: HTMLElement, name: string): Element | undefined =>
    [...root.querySelectorAll('[data-member-row], tr[data-row]')].find((r) =>
      r.textContent?.includes(name),
    );

  it('key off: the invite and the actions of today', async () => {
    const { f, root } = await render({ on: false });
    expect(root.textContent).toContain(ROLE_CHANGE_NOTE);
    await click(f, root.querySelector('header app-list-create button'));
    expect(root.querySelector('[data-role-option="MANAGER"]')).not.toBeNull();
    expect(root.querySelector('app-team-invite')).toBeNull();
    await click(f, rowOf(root, 'Gabi')?.querySelector('button'));
    expect(root.querySelector('app-person-access')).toBeNull();
    expect(root.querySelector('[data-remove-member]')).not.toBeNull();
  });

  it('key off, on a computer: the menu of a row is the one of today', async () => {
    const { f, root } = await render({ on: false, mobile: false });
    await click(f, rowOf(root, 'Fina')?.querySelector('app-actions-menu button'));
    expect(document.querySelector('[data-remove-member]')).not.toBeNull();
    expect(document.querySelector('[data-see-access]')).toBeNull();
    expect(document.querySelector('[data-edit-access]')).toBeNull();
    expect(document.querySelector('[data-swap-access]')).toBeNull();
    const menu = document.querySelector('[data-remove-member]')?.parentElement;
    expect(menu?.textContent).toContain(ROLE_CHANGE_NOTE);
  });

  it('key on: the invite asks who and what the person may do', async () => {
    const { f, root } = await render();
    expect(root.textContent).not.toContain(ROLE_CHANGE_NOTE);
    await click(f, root.querySelector('header app-list-create button'));
    expect(root.querySelector('app-team-invite [data-start="Financeiro"]')).not.toBeNull();
    expect(root.querySelector('[data-role-option]')).toBeNull();
  });

  it('the old link of Convites opens the new invite, the one of an owner stays as it was', async () => {
    const first = await render({ query: { convidar: 'pessoa' } });
    expect(first.root.querySelector('app-team-invite')).not.toBeNull();
    TestBed.resetTestingModule();
    const second = await render({ query: { convidar: 'proprietario' } });
    expect(second.root.querySelector('app-team-invite')).toBeNull();
    expect(second.root.querySelector('app-owner-invite-picker')).not.toBeNull();
  });

  it('driver: goes to the list of always, and Back returns to who to invite', async () => {
    const { f, root } = await render();
    await click(f, root.querySelector('header app-list-create button'));
    await click(f, root.querySelector('[data-role-choice="DRIVER"] input'));
    await click(f, root.querySelector('[data-team-next]'));
    expect(root.querySelector('app-team-invite')).toBeNull();
    expect(invitableDrivers).toHaveBeenCalledTimes(1);
    expect(root.querySelector('[data-role-option]')).toBeNull();
    await click(f, root.querySelector('app-invite-sheet [aria-label="Voltar"]'));
    expect(root.querySelector('app-team-invite')).not.toBeNull();
  });

  it('driver: Back waits while the invite is on its way', async () => {
    invitableDrivers.mockReturnValueOnce(
      of([
        {
          id: 'drv-1',
          name: 'Ana Exemplo',
          email: 'ana@exemplo.test',
          lastInviteId: null,
          lastInviteStatus: null,
        },
      ]),
    );
    const { f, root } = await render();
    await click(f, root.querySelector('header app-list-create button'));
    await click(f, root.querySelector('[data-role-choice="DRIVER"] input'));
    await click(f, root.querySelector('[data-team-next]'));
    const back = () =>
      root.querySelector<HTMLButtonElement>('app-invite-sheet [aria-label="Voltar"]');
    expect(back()?.disabled).toBe(false);
    create.mockReturnValueOnce(NEVER);
    await click(f, root.querySelector('[data-invitable-driver] button'));
    expect(create).toHaveBeenCalledTimes(1);
    expect(back()?.disabled).toBe(true);
  });

  it('the person of the team appears by the name of the access and has a filter', async () => {
    const { root } = await render();
    expect(rowOf(root, 'Fina')?.textContent).toContain('Contas do mês');
    expect(root.querySelector('app-filter-chip-group')?.textContent).toContain('Equipe');
  });

  it('phone: the actions of a person of the team open their page', async () => {
    const { f, root } = await render();
    await click(f, rowOf(root, 'Fina')?.querySelector('button'));
    expect(root.querySelector('app-person-access')?.textContent).toContain('Contas do mês');
    expect(root.querySelector('app-members-sheet [data-remove-member]')).toBeNull();
  });

  it('computer: the menu goes straight to the permissions; a driver has none', async () => {
    const { f, root } = await render({ mobile: false });
    await click(f, rowOf(root, 'Moto')?.querySelector('app-actions-menu button'));
    expect(document.querySelector('[data-see-access]')).toBeNull();
    await click(f, rowOf(root, 'Moto')?.querySelector('app-actions-menu button'));
    await click(f, rowOf(root, 'Fina')?.querySelector('app-actions-menu button'));
    await click(f, document.querySelector('[data-edit-access]'));
    expect(
      root.querySelector<HTMLElement>('app-person-access [data-person-step]')?.dataset[
        'personStep'
      ],
    ).toBe('access');
  });

  describe('where the invite is', () => {
    /** What `ShellDock` says while the bottom bar is on the screen. */
    function showBar(f: ComponentFixture<CompanyMembers>): DockStore {
      const dock = TestBed.inject(DockStore);
      dock.visible.set(true);
      f.detectChanges();
      return dock;
    }
    const top = (root: HTMLElement) => root.querySelector<HTMLElement>('header app-list-create');

    it('phone: the + of the bottom bar opens the invite, and the top has no button', async () => {
      const { f, root } = await render();
      const dock = showBar(f);
      expect(top(root)?.classList).toContain('hidden');
      expect(dock.offer()?.label()).toBe('Convidar pessoa');
      expect(dock.offer()?.icon?.()).toBe('plus');
      expect(dock.offer()?.neutral?.()).toBe(false);
      dock.offer()?.run();
      await settle(f);
      expect(root.querySelector('app-team-invite')).not.toBeNull();
    });

    it('phone, alone in the company: the + is there too, and the button of the text is grey', async () => {
      const { f, root } = await render({ people: roster.slice(0, 1) });
      const dock = showBar(f);
      expect(dock.offer()?.label()).toBe('Convidar pessoa');
      const button = root.querySelector('[data-empty] button[data-invite-open]');
      expect(button?.textContent?.trim()).toBe('Convidar pessoa');
      expect(button?.className).not.toContain('bg-primary');
      await click(f, button);
      expect(root.querySelector('app-team-invite')).not.toBeNull();
    });

    it('computer: the button stays at the top, with its words and its drawing', async () => {
      const { f, root } = await render({ mobile: false });
      expect(top(root)?.classList).not.toContain('hidden');
      const button = top(root)?.querySelector('button');
      expect(button?.textContent?.trim()).toBe('Convidar');
      expect(button?.getAttribute('aria-label')).toBe('Convidar pessoa');
      expect(button?.className).toContain('bg-primary');
      await click(f, button);
      expect(root.querySelector('app-team-invite')).not.toBeNull();
    });

    it('computer, alone in the company: the button is at the top as in Atividade, the text one is grey', async () => {
      const { root } = await render({ mobile: false, people: roster.slice(0, 1) });
      expect(top(root)?.querySelector('button')?.className).toContain('bg-primary');
      const buttons = root.querySelectorAll('[data-invite-open]');
      expect(buttons).toHaveLength(1);
      expect(buttons[0].className).not.toContain('bg-primary');
    });
  });

  describe('computer: the table of the Atividade tab', () => {
    const invite = (over: Partial<InviteResponse>): InviteResponse => ({
      id: 'i1',
      email: 'nova@exemplo.test',
      role: 'MANAGER',
      status: 'PENDING',
      expiresAt: '2099-01-01T12:00:00Z',
      createDate: since,
      ...over,
    });
    const invites = [
      invite({}),
      invite({ id: 'i2', email: 'velha@exemplo.test', name: 'Vera Exemplo', status: 'EXPIRED' }),
    ];
    const words = (el?: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const cells = (row?: Element) => [...(row?.querySelectorAll('td') ?? [])].map(words);

    it('has the same list, headers in normal case and the e-mail under the name', async () => {
      const { root } = await render({ mobile: false, invites });
      expect(root.querySelector('app-people-table > table')).toBeNull();
      expect([...root.querySelectorAll('app-data-list th')].map(words)).toEqual([
        'Pessoa',
        'Perfil',
        'Situação',
        'Data',
        'Ações',
      ]);
      expect(
        [...root.querySelectorAll('tr[data-row]')].map((r) => r.getAttribute('data-record')),
      ).toEqual(['member:o1', 'member:s1', 'member:g1', 'member:d1', 'invite:i2', 'invite:i1']);
      expect(cells(rowOf(root, 'Fina')).slice(0, 4)).toEqual([
        'FE Fina Exemplo fina@exemplo.test',
        'Contas do mês',
        'Ativo',
        'Desde 02/03/2026',
      ]);
    });

    it('the note of the owner is under the name, and the row has no menu', async () => {
      const { root } = await render({ mobile: false });
      const row = rowOf(root, 'Dona');
      expect(words(row?.querySelector('td:first-child [data-locked]'))).toBe(LAST_OWNER_LOCKED);
      expect(row?.querySelector('app-actions-menu')).toBeNull();
    });

    it('an invite says when it was sent and how long it lasts; an expired one is sent again', async () => {
      const { root } = await render({ mobile: false, invites });
      const open = cells(rowOf(root, 'nova@'));
      expect(open[2]).toBe('Convite enviado');
      expect(open[3]).toMatch(/^Enviado em 02\/03\/2026 Expira em \d+ dias$/);
      const old = rowOf(root, 'Vera');
      expect(cells(old)[2]).toBe('Expirado');
      expect(words(old?.querySelector('[data-inline-resend]'))).toBe('Reenviar');
      expect(rowOf(root, 'nova@')?.querySelector('[data-inline-resend]')).toBeNull();
    });

    it('the menu of an invite keeps its actions', async () => {
      const { f, root } = await render({ mobile: false, invites });
      await click(f, rowOf(root, 'Vera')?.querySelector('app-actions-menu button'));
      const menu = document.querySelector('[data-cancel-invite]')?.parentElement;
      expect([...(menu?.querySelectorAll('[role=menuitem]') ?? [])].map(words)).toEqual([
        'Reenviar convite',
        'Copiar link',
        'Enviar pelo WhatsApp',
        'Cancelar convite',
      ]);
    });
  });

  describe('the same page as Atividade', () => {
    const follows = (root: HTMLElement, selectors: string[]) =>
      selectors
        .map((s) => root.querySelector(s)!)
        .reduce((a, b) => {
          expect(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
          return b;
        });

    it('tabs, filters, four cards, chips and then the list', async () => {
      const { root } = await render();
      follows(root, [
        'app-people-tabs',
        '[data-members-top]',
        'app-list-kpis',
        'app-filter-chip-group',
        '[data-member-row]',
      ]);
      expect(root.querySelectorAll('[data-kpi]')).toHaveLength(4);
    });

    it('the invites answer before the people: the search stays, with its focus, until they come', async () => {
      const membersLoaded = signal(false);
      const membersLoading = signal(true);
      const { f, root } = await render({ membersLoaded, membersLoading });
      // The stub of the invites already says "loaded": it is the answer that came first.
      const box = root.querySelector<HTMLInputElement>('#members-search')!;
      expect(box).not.toBeNull();
      expect(root.querySelector('[data-skeleton]')).not.toBeNull();
      document.body.append(root);
      box.focus();
      membersLoaded.set(true);
      membersLoading.set(false);
      await settle(f);
      expect(root.querySelector('#members-search')).toBe(box);
      expect(document.activeElement).toBe(box);
      expect(root.querySelector('[data-skeleton]')).toBeNull();
      expect(root.querySelectorAll('[data-member-row]')).toHaveLength(roster.length);
    });

    it('the people did not come: no skeleton is left waiting', async () => {
      const { root } = await render({ membersLoaded: signal(false) });
      expect(root.querySelector('[data-skeleton], #members-search')).toBeNull();
    });

    it('alone: the filter row stays in its place, without chips, and a search can come up empty', async () => {
      const { f, root } = await render({ people: roster.slice(0, 1) });
      follows(root, [
        'app-people-tabs',
        '[data-members-top]',
        'app-list-kpis',
        '[data-member-row]',
      ]);
      expect(root.querySelector('app-filter-chip-group')).toBeNull();
      const box = root.querySelector<HTMLInputElement>('#members-search')!;
      box.value = 'zzz';
      box.dispatchEvent(new Event('input'));
      await settle(f);
      expect(root.querySelector('[data-empty-search]')).not.toBeNull();
      expect(root.querySelector('[data-empty]')).toBeNull();
      expect(root.querySelector('[data-kpi="total"]')?.textContent).toContain('1');
    });
  });
});
