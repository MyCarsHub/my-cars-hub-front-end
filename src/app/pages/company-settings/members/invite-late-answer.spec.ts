import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { type Observable, Subject, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
  beforeEach(() => {
    stubMedia('(prefers-reduced-motion: reduce)');
    [success, error, listInvites].forEach((fn) => fn.mockClear());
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
            invitableDrivers: () => of([driver]),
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

  it('team: the sheet does not close while it sends, so the answer finds its opening', async () => {
    const f = await render(true);
    await open(f);
    await click(f, '[data-team-next]');
    await click(f, '[data-team-next]');
    writeManager(f);
    await click(f, '[data-team-next]');
    if (!answer.observed) await click(f, '[data-team-next]');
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
