import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { type Observable, Subject, of } from 'rxjs';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stubMedia } from '../../../components/core/bottom-sheet/sheet.testing';
import { LayoutStore } from '../../../components/core/layouts/layout.store';
import { CompanyMembersService } from '../../../services/company-members.service';
import { FeatureFlagsService } from '../../../services/feature-flags.service';
import { InviteShareService } from '../../../services/invite-share.service';
import { InvitesService } from '../../../services/invites.service';
import { NotificationService } from '../../../services/notification.service';
import { OwnerAccessService } from '../../../services/owner-access.service';
import { OwnersService } from '../../../services/owners.service';
import { SessionService } from '../../../services/session.service';
import { LOOKS, lookProviders } from '../../../services/ui-next.testing';
import type { InvitableDriver } from '../../../types/invite.types';
import { ACCESS_OPTIONS } from './access/access-options.testing';
import { INVITE_UNKNOWN } from './invite-failure';
import { CompanyMembers } from './members';

// The worker is reused: a lazy import still open at the end breaks that file for the next specs.
afterAll(() => vi.dynamicImportSettled());

type Page = ComponentFixture<CompanyMembers>;

const LINK = 'https://exemplo.test/convite/abc';
const NEW_DRIVER: InvitableDriver = {
  id: 'drv-1',
  name: 'Ana Exemplo',
  email: 'ana@exemplo.test',
  lastInviteId: null,
  lastInviteStatus: null,
};
const EXPIRED_DRIVER: InvitableDriver = {
  ...NEW_DRIVER,
  lastInviteId: 'inv-old',
  lastInviteStatus: 'EXPIRED',
};
const OWNER = {
  id: 'ow1',
  fullName: 'Otto Exemplo',
  cpfMasked: '***.***.**4-56',
  cnpjMasked: null,
  email: 'otto@exemplo.test',
};

/** The answer of an invite sent from an opening of the sheet that is already over. */
describe.each(LOOKS)('Membros: the answer of an earlier opening ($look)', ({ next }) => {
  const success = vi.fn();
  const error = vi.fn();
  const listInvites = vi.fn(() => of([]));
  let answer: Subject<object>;
  let driver: InvitableDriver;
  const invitableDrivers = vi.fn(() => of([driver]));
  beforeEach(() => {
    stubMedia('(prefers-reduced-motion: reduce)');
    [success, error, listInvites, invitableDrivers].forEach((fn) => fn.mockClear());
    answer = new Subject();
    driver = NEW_DRIVER;
  });
  afterEach(() => vi.unstubAllGlobals());

  async function render(staffAccess = false): Promise<Page> {
    const held = (): Observable<object> => answer;
    TestBed.configureTestingModule({
      providers: [
        ...lookProviders(next),
        provideRouter([]),
        { provide: LayoutStore, useValue: { isMobile: signal(true) } },
        { provide: FeatureFlagsService, useValue: { staffAccess: signal(staffAccess) } },
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})) } },
        {
          provide: OwnersService,
          useValue: { list: () => of([OWNER]), get: () => of({ owner: OWNER, vehicles: [] }) },
        },
        {
          provide: OwnerAccessService,
          useValue: { status: () => of({ state: 'NONE' }), inviteWithLink: held },
        },
        {
          provide: CompanyMembersService,
          useValue: {
            members: signal([]),
            loading: signal(false),
            loaded: signal(true),
            list: () => of([]),
            accessOptions: () => of(ACCESS_OPTIONS),
          },
        },
        {
          provide: InvitesService,
          useValue: {
            invites: signal([]),
            loading: signal(false),
            loaded: signal(true),
            list: listInvites,
            invitableDrivers,
            create: held,
            resend: held,
          },
        },
        {
          provide: SessionService,
          useValue: {
            getItem: () => null,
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
        { provide: NotificationService, useValue: { success, error, info: vi.fn() } },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(CompanyMembers);
    await settle(f);
    return f;
  }

  async function settle(f: Page): Promise<void> {
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
  }
  const root = (f: Page): HTMLElement => f.nativeElement as HTMLElement;
  async function click(f: Page, css: string): Promise<void> {
    const target = root(f).querySelector<HTMLElement>(css);
    if (!target) throw new Error(`${css} is not on the screen`);
    target.click();
    await settle(f);
  }
  async function submit(f: Page, css: string): Promise<void> {
    root(f).querySelector(css)?.dispatchEvent(new Event('submit'));
    await settle(f);
  }
  function fill(f: Page, id: string, value: string): void {
    const field = root(f).querySelector<HTMLInputElement>('#' + id);
    if (!field) throw new Error(`${id} is not on the screen`);
    field.value = value;
    field.dispatchEvent(new Event('input'));
    f.detectChanges();
  }
  const typed = (f: Page): string[] =>
    ['name', 'email'].map(
      (id) => root(f).querySelector<HTMLInputElement>('#invite-' + id)?.value ?? '',
    );
  const open = (f: Page): Promise<void> => click(f, '[data-invite-open]');
  const close = (f: Page): Promise<void> => click(f, 'app-members-sheet [aria-label="Fechar"]');
  const sentScreen = (f: Page): Element | null => root(f).querySelector('[data-invite-sent]');

  async function toManager(f: Page): Promise<void> {
    await open(f);
    await click(f, '[data-role-option="MANAGER"]');
  }
  function writeManager(f: Page): void {
    fill(f, 'invite-name', 'Mara Exemplo');
    fill(f, 'invite-email', 'mara@exemplo.test');
    fill(f, 'invite-cpf', '52998224725');
    fill(f, 'invite-phone', '11999990000');
  }
  async function sendDriver(f: Page): Promise<void> {
    await open(f);
    await click(f, '[data-role-option="DRIVER"]');
    await click(f, '[data-invitable-driver] button');
  }

  const SEND: Record<string, { name: string; send(f: Page): Promise<void> }> = {
    manager: {
      name: 'Mara Exemplo',
      send: async (f) => {
        await toManager(f);
        writeManager(f);
        await submit(f, '#invite-manager-form');
      },
    },
    driver: { name: 'Ana Exemplo', send: sendDriver },
    'driver with an expired invite': {
      name: 'Ana Exemplo',
      send: async (f) => {
        driver = EXPIRED_DRIVER;
        await sendDriver(f);
      },
    },
    owner: {
      name: 'Otto Exemplo',
      send: async (f) => {
        await open(f);
        await click(f, '[data-role-option="VEHICLE_OWNER"]');
        await click(f, '[data-owner-id="ow1"]');
        await submit(f, '[data-owner-invite-email-form]');
      },
    },
  };

  async function sent(f: Page): Promise<void> {
    answer.next({ id: 'i1', email: 'x@exemplo.test', role: 'MANAGER', acceptUrl: LINK });
    await settle(f);
  }

  describe.each(Object.keys(SEND))('%s', (role) => {
    it('same opening: the link is on screen', async () => {
      const f = await render();
      await SEND[role].send(f);
      await sent(f);
      expect(sentScreen(f)).not.toBeNull();
    });

    it.each(['answered, then opened', 'opened, then answered'])('closed, %s', async (order) => {
      const f = await render();
      await SEND[role].send(f);
      expect(answer.observed).toBe(true);
      await close(f);
      if (order === 'answered, then opened') await sent(f);
      await open(f);
      if (order === 'opened, then answered') await sent(f);
      expect(sentScreen(f)).toBeNull();
      expect(root(f).querySelector('[data-role-option]')).not.toBeNull();
      expect(root(f).innerHTML).not.toContain(LINK);
      expect(success).toHaveBeenCalledTimes(1);
      expect(success.mock.calls[0][0]).toContain(SEND[role].name);
      expect(listInvites).toHaveBeenCalledTimes(2);
    });

    it('failed with another opening on screen: the toast says who', async () => {
      const f = await render();
      await SEND[role].send(f);
      await close(f);
      await open(f);
      answer.error(new HttpErrorResponse({ status: 503 }));
      await settle(f);
      expect(error.mock.calls).toEqual([[`Convite para ${SEND[role].name}: ${INVITE_UNKNOWN}`]]);
    });
  });

  it('another invite being written when the answer arrives stays as it is', async () => {
    const f = await render();
    await SEND['driver'].send(f);
    await close(f);
    await toManager(f);
    writeManager(f);
    await sent(f);
    expect(typed(f)).toEqual(['Mara Exemplo', 'mara@exemplo.test']);
    expect(sentScreen(f)).toBeNull();
  });

  it('the sent screen of another invite stays, and the toast tells the earlier one', async () => {
    const f = await render();
    await SEND['driver'].send(f);
    const first = answer;
    await close(f);
    answer = new Subject();
    await SEND['manager'].send(f);
    await sent(f);
    first.next({ id: 'i0', email: 'ana@exemplo.test', role: 'DRIVER', acceptUrl: LINK + '-old' });
    await settle(f);
    expect(success).toHaveBeenCalledWith('Convite enviado para «Ana Exemplo».');
    expect(root(f).querySelector<HTMLInputElement>('[data-share-link]')?.value).toBe(LINK);
  });

  it.each(['sent', 'refused'])(
    'the next manager written over the first stays, and the first is %s',
    async (how) => {
      const f = await render();
      await SEND['manager'].send(f);
      await close(f);
      await toManager(f);
      fill(f, 'invite-name', 'Nina Exemplo');
      fill(f, 'invite-email', 'nina@exemplo.test');
      if (how === 'sent') await sent(f);
      else {
        answer.error(new HttpErrorResponse({ status: 403, error: { message: 'Sem permissão.' } }));
        await settle(f);
        expect(error.mock.calls).toEqual([['Convite para Mara Exemplo: Sem permissão.']]);
      }
      expect(typed(f)).toEqual(['Nina Exemplo', 'nina@exemplo.test']);
      expect(root(f).querySelector('app-invite-sheet [role="alert"]')).toBeNull();
    },
  );

  it('a manager already invited is not left written for a second send', async () => {
    const f = await render();
    await SEND['manager'].send(f);
    await close(f);
    await sent(f);
    await toManager(f);
    expect(typed(f)).toEqual(['', '']);
  });

  async function sendTeam(f: Page): Promise<void> {
    await open(f);
    await click(f, '[data-team-next]');
    await click(f, '[data-team-next]');
    writeManager(f);
    await click(f, '[data-team-next]');
    if (!answer.observed) await click(f, '[data-team-next]');
  }

  describe('one message for each invite, wherever the person is', () => {
    const stay = async (): Promise<void> => undefined;
    const toRole = (role: string) => (f: Page) => click(f, `[data-role-option="${role}"]`);
    const reopen =
      (...steps: string[]) =>
      async (f: Page) => {
        await close(f);
        await open(f);
        for (const css of steps) await click(f, css);
      };
    const MANAGER = '[data-role-option="MANAGER"]';
    const DRIVERS = '[data-role-option="DRIVER"]';
    const OWNERS = ['[data-role-option="VEHICLE_OWNER"]', '[data-owner-id="ow1"]'];
    const leavePage = async (f: Page): Promise<void> => f.destroy();
    /** Everywhere the sheet lets the person go while the invite is on its way. */
    const WHERE: Record<string, Record<string, (f: Page) => Promise<void>>> = {
      manager: {
        'same screen': stay,
        'sheet closed': close,
        'reopened on the same screen': reopen(MANAGER),
        'reopened on another': reopen(DRIVERS),
        'page left': leavePage,
      },
      driver: {
        'same screen': stay,
        'on Gerenciador': toRole('MANAGER'),
        'on Proprietário': toRole('VEHICLE_OWNER'),
        'sheet closed': close,
        'reopened on the same screen': reopen(DRIVERS),
        'reopened on another': reopen(MANAGER),
        'page left': leavePage,
      },
      owner: {
        'same screen': stay,
        'sheet closed': close,
        'reopened on the same screen': reopen(...OWNERS),
        'reopened on another': reopen(DRIVERS),
        'page left': leavePage,
      },
      team: { 'same screen': stay, 'page left': leavePage },
    };
    WHERE['driver with an expired invite'] = WHERE['driver'];

    const cells = Object.entries(WHERE).flatMap(([kind, places]) =>
      Object.keys(places).flatMap((place) =>
        ([0, 503, 403, 'sent'] as const).map((how) => ({ kind, place, how })),
      ),
    );

    /** What the person can read: the toasts, the alerts of the sheets and the sent screen. */
    function messages(f: Page, left: boolean): string[] {
      const toasts = [...success.mock.calls, ...error.mock.calls].map(([words]) => String(words));
      if (left) return toasts;
      const alerts = [
        ...root(f).querySelectorAll(
          'app-invite-sheet [role="alert"], app-team-invite [role="alert"]',
        ),
      ].map((alert) => alert.textContent ?? '');
      // In the look of before, the step with the link comes with a toast.
      const screens = next && sentScreen(f) ? ['sent screen'] : [];
      return [...toasts, ...alerts, ...screens];
    }

    it.each(cells)('$kind, $place: $how', async ({ kind, place, how }) => {
      const f = await render(kind === 'team');
      await (kind === 'team' ? sendTeam(f) : SEND[kind].send(f));
      expect(answer.observed).toBe(true);
      await WHERE[kind][place](f);
      const left = place === 'page left';
      if (how === 'sent') {
        answer.next({ id: 'i1', email: 'x@exemplo.test', role: 'MANAGER', acceptUrl: LINK });
      } else {
        answer.error(new HttpErrorResponse({ status: how, error: { message: 'Recusado.' } }));
      }
      if (!left) await settle(f);
      expect(messages(f, left)).toHaveLength(1);
      if (how === 'sent') expect(sentScreen(f) !== null && !left).toBe(place === 'same screen');
    });

    it.each(['manager', 'owner'])('%s: no other step is open while it sends', async (kind) => {
      const f = await render();
      await SEND[kind].send(f);
      expect(root(f).querySelector('[data-role-option]')).toBeNull();
      expect(
        root(f).querySelector<HTMLButtonElement>('app-members-sheet [aria-label="Voltar"]')
          ?.disabled,
      ).toBe(true);
    });
  });

  it.runIf(next)('a driver refused after "Convidar outra pessoa": the toast says it', async () => {
    const f = await render();
    await SEND['driver'].send(f);
    const first = answer;
    answer = new Subject();
    await click(f, '[data-role-option="MANAGER"]');
    writeManager(f);
    await submit(f, '#invite-manager-form');
    await sent(f);
    const again = [...root(f).querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Convidar outra pessoa'),
    );
    again?.click();
    await vi.waitFor(() => expect(sentScreen(f)).toBeNull());
    await settle(f);
    expect(root(f).querySelector('[data-role-option]')).not.toBeNull();
    first.error(new HttpErrorResponse({ status: 503 }));
    await settle(f);
    expect(error.mock.calls).toEqual([[`Convite para Ana Exemplo: ${INVITE_UNKNOWN}`]]);
  });

  it.each(['driver', 'driver with an expired invite'])(
    '%s: the list opened again is read after the late success',
    async (kind) => {
      const f = await render();
      await SEND[kind].send(f);
      await close(f);
      await open(f);
      await click(f, '[data-role-option="DRIVER"]');
      expect(invitableDrivers).toHaveBeenCalledTimes(2);
      invitableDrivers.mockReturnValueOnce(of([]));
      answer.next({ id: 'i1', email: 'ana@exemplo.test', role: 'DRIVER', acceptUrl: LINK });
      await settle(f);
      expect(invitableDrivers).toHaveBeenCalledTimes(3);
      expect(root(f).querySelector('[data-invitable-driver]')).toBeNull();
    },
  );

  it('team: the sheet does not close while it sends, so the answer finds its opening', async () => {
    const f = await render(true);
    await sendTeam(f);
    expect(answer.observed).toBe(true);
    root(f)
      .querySelectorAll<HTMLElement>('app-team-invite [aria-label="Fechar"]')
      .forEach((x) => x.click());
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle(f);
    expect(root(f).querySelector('app-team-invite')).not.toBeNull();
    await sent(f);
    expect(sentScreen(f)).not.toBeNull();

    await click(f, 'app-invite-sheet [aria-label="Fechar"]');
    await open(f);
    expect(sentScreen(f)).toBeNull();
    expect(root(f).querySelector('app-team-invite')).not.toBeNull();
  });
});
