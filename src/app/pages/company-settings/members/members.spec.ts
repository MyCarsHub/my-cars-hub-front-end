import { type HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Component, WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { NEVER, Observable, Subject, config, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock, type MockInstance } from 'vitest';

import { CompanyMembers, MEMBERS_AUTO_REFRESH_MS } from './members';
import { INVITE_UNKNOWN } from './invite-failure';
import { DRIVER_CREATE_ROUTE } from './invite-sheet';
import { LayoutStore } from '../../../components/core/layouts/layout.store';
import { ApiErrorService } from '../../../services/api-error.service';
import { CompanyMembersService } from '../../../services/company-members.service';
import { FeatureFlagsService } from '../../../services/feature-flags.service';
import { InvitesService } from '../../../services/invites.service';
import { NotificationService } from '../../../services/notification.service';
import { OwnerAccessService } from '../../../services/owner-access.service';
import { OWNED_HTTP_ERRORS } from '../../../services/http-errors.context';
import { OwnersService } from '../../../services/owners.service';
import { SessionService } from '../../../services/session.service';
import type { CompanyMemberResponse } from '../../../types/company-member.types';
import type { CreateInviteRequest, InvitableDriver, InviteResponse } from '../../../types/invite.types';
import { PHONES, UNFIT_PHONES, acceptsPaste } from '../../../utils/phone-cases.testing';

/**
 * The Members page, rendered for real with its children (cards, tables, sheets, invite
 * form). Only the HTTP-facing services and the session are doubled; every assertion reads
 * the rendered DOM.
 *
 * Two contract facts the cases rely on: there is NO role-change endpoint (so no promote or
 * demote case exists here), and removal writes `status = 'REMOVED'` — nothing assumes the
 * person is deleted, and the copy speaks of losing access.
 */
@Component({ template: '' })
class DriverCreateStub {}

const DAY = 24 * 60 * 60 * 1000;
const inDays = (n: number): string => new Date(Date.now() + n * DAY).toISOString();

describe('CompanyMembers — pessoas da empresa', () => {
  const ME = 'user-eu';

  const owner: CompanyMemberResponse = {
    userId: 'user-dono',
    name: 'Dona Ana',
    email: 'ana@empresa.com.br',
    role: 'OWNER',
    memberSince: '2026-01-10T12:00:00Z',
  };
  const manager: CompanyMemberResponse = {
    userId: 'user-gerente',
    name: 'Gerente Bruno',
    email: 'bruno@empresa.com.br',
    role: 'MANAGER',
    memberSince: '2026-03-02T12:00:00Z',
  };
  const driver: CompanyMemberResponse = {
    userId: 'user-motorista',
    name: 'Motorista Caio',
    email: 'caio@empresa.com.br',
    role: 'DRIVER',
    memberSince: '2026-05-20T12:00:00Z',
  };

  const pendingInvite: InviteResponse = {
    id: 'inv-1',
    email: 'convidada@empresa.com.br',
    role: 'MANAGER',
    status: 'PENDING',
    expiresAt: inDays(6),
    createDate: '2026-10-01T12:00:00Z',
  };
  const expiredInvite: InviteResponse = {
    ...pendingInvite,
    id: 'inv-2',
    email: 'expirada@empresa.com.br',
    status: 'EXPIRED',
    expiresAt: inDays(-3),
  };
  /** ACCEPTED: the SAME person the roster already returns. Never a row. */
  const acceptedInvite: InviteResponse = {
    ...pendingInvite,
    id: 'inv-3',
    email: 'bruno@empresa.com.br',
    status: 'ACCEPTED',
  };
  const driverInvite: InviteResponse = {
    ...pendingInvite,
    id: 'inv-4',
    email: 'motorista.novo@empresa.com.br',
    role: 'DRIVER',
  };

  /** A registered owner, and a pending invite of his (role VEHICLE_OWNER, no name in the list). */
  const OW1 = '0b5e1c2a-4f3d-4a8e-9c71-2d6f8e9a1b01';
  const OW2 = '0b5e1c2a-4f3d-4a8e-9c71-2d6f8e9a1b02';
  const ownerAntonio = {
    id: OW1,
    fullName: 'Antônio Ribeiro',
    cpfMasked: '***.***.**4-56',
    cnpjMasked: null,
    email: 'antonio@empresa.com.br',
  };
  const ownerInvitePending: InviteResponse = {
    ...pendingInvite,
    id: 'inv-owner',
    email: 'antonio@empresa.com.br',
    role: 'VEHICLE_OWNER',
  };

  let list: ReturnType<typeof vi.fn>;
  let inviteList: ReturnType<typeof vi.fn>;
  let create: Mock<(payload: CreateInviteRequest) => Observable<unknown>>;
  let resendInvite: Mock<(id: string) => Observable<unknown>>;
  let invitableDrivers: ReturnType<typeof vi.fn>;
  let cancelInvite: ReturnType<typeof vi.fn>;
  let ownerInvite: ReturnType<typeof vi.fn>;
  let ownerRevoke: ReturnType<typeof vi.fn>;
  let remove: ReturnType<typeof vi.fn>;
  let success: ReturnType<typeof vi.fn>;
  let toast: ReturnType<typeof vi.fn>;
  /** A cada convite: a tela disse que mostra ela mesma o erro (`ownedErrors`)? */
  let owned: boolean[];
  let companyId: string;
  let isMobile: WritableSignal<boolean>;

  function error(status: number, message = 'falhou', code?: string): HttpErrorResponse {
    return new HttpErrorResponse({ status, error: { message, code } });
  }

  interface RenderOptions {
    roster?: CompanyMemberResponse[];
    invites?: InviteResponse[];
    /** Invites per read, for cases where the server changes between two loads. */
    invitesImpl?: () => InviteResponse[];
    listImpl?: () => Observable<CompanyMemberResponse[]>;
    mobile?: boolean;
    invitesNever?: boolean;
    /** `selectedCompanyName` of the session — named in the WhatsApp text. */
    companyName?: string | null;
    /** `GET /v1/invites/invitable-drivers` — what the Motorista option lists. */
    invitable?: InvitableDriver[];
    /** Query params of the page URL (the links from old Convites and from an owner). */
    query?: Record<string, string>;
    /** `GET /owners` — what the e-mail fallback join of owner invites reads. */
    owners?: (typeof ownerAntonio)[];
  }

  /** @param tokenRole the CALLER's role, read from the token — the `roleGuard` source. */
  function render(
    tokenRole: string | null,
    {
      roster = [owner, manager, driver],
      invites = [],
      invitesImpl,
      listImpl,
      mobile = true,
      invitesNever = false,
      companyName = null,
      invitable = [],
      query,
      owners = [ownerAntonio],
    }: RenderOptions = {},
  ): ComponentFixture<CompanyMembers> {
    TestBed.resetTestingModule();
    const members = signal<CompanyMemberResponse[]>([]);
    const mLoading = signal(false);
    const mLoaded = signal(false);
    const inviteSignal = signal<InviteResponse[]>([]);
    const iLoading = signal(false);
    const iLoaded = signal(false);
    isMobile = signal(mobile);

    // The impl goes in HERE: `list()` runs in `ngOnInit`, during `createComponent`.
    list = vi.fn(() => {
      mLoading.set(true);
      const source =
        listImpl?.() ??
        new Observable<CompanyMemberResponse[]>((sub) => {
          sub.next(roster);
          sub.complete();
        });
      return new Observable<CompanyMemberResponse[]>((sub) =>
        source.subscribe({
          next: (value) => {
            members.set(value);
            mLoaded.set(true);
            mLoading.set(false);
            sub.next(value);
          },
          error: (e) => {
            mLoading.set(false);
            sub.error(e);
          },
          complete: () => sub.complete(),
        }),
      );
    });
    remove = vi.fn((id: string) => {
      members.update((l) => l.filter((m) => m.userId !== id));
      return of(undefined);
    });
    success = vi.fn();
    toast = vi.fn();
    owned = [];
    companyId = 'c1';
    const noteOwned = (context?: HttpContext): number =>
      owned.push(context?.get(OWNED_HTTP_ERRORS) ?? false);
    inviteList = vi.fn(() => {
      if (invitesNever) {
        iLoading.set(true);
        return NEVER;
      }
      const next = invitesImpl ? invitesImpl() : invites;
      inviteSignal.set(next);
      iLoaded.set(true);
      return of(next);
    });
    create = vi.fn((payload: CreateInviteRequest) =>
      of({ ...pendingInvite, id: 'inv-new', email: payload.email, role: payload.role }),
    );
    resendInvite = vi.fn(() => of(undefined));
    invitableDrivers = vi.fn(() => of(invitable));
    cancelInvite = vi.fn(() => of(undefined));
    ownerInvite = vi.fn((_id: string, email: string) =>
      of({ ...ownerInvitePending, id: 'inv-owner-new', email, acceptUrl: null }),
    );
    ownerRevoke = vi.fn(() => of(undefined));

    TestBed.configureTestingModule({
      imports: [CompanyMembers],
      providers: [
        provideRouter([{ path: DRIVER_CREATE_ROUTE.slice(1), component: DriverCreateStub }]),
        provideNoopAnimations(),
        ApiErrorService,
        { provide: LayoutStore, useValue: { isMobile } },
        // `STAFF_ACCESS` off: the page of today. With it on, see `members-team.spec.ts`.
        { provide: FeatureFlagsService, useValue: { staffAccess: signal(false) } },
        // The Proprietário step of the invite sheet lists the owners with their access state.
        {
          provide: OwnersService,
          useValue: {
            list: () => of(owners),
            get: () => of({ owner: ownerAntonio, vehicles: [] }),
          },
        },
        {
          provide: OwnerAccessService,
          useValue: {
            status: () => of({ state: 'NONE' }),
            inviteWithLink: ownerInvite,
            revoke: ownerRevoke,
          },
        },
        ...(query
          ? [
              {
                provide: ActivatedRoute,
                useValue: { queryParamMap: of(convertToParamMap(query)) },
              },
            ]
          : []),
        {
          provide: CompanyMembersService,
          useValue: {
            members: members.asReadonly(),
            loading: mLoading.asReadonly(),
            loaded: mLoaded.asReadonly(),
            list,
            remove,
          },
        },
        {
          provide: InvitesService,
          useValue: {
            invites: inviteSignal.asReadonly(),
            loading: iLoading.asReadonly(),
            loaded: iLoaded.asReadonly(),
            list: inviteList,
            // Only the payload: the request context is a matter of who shows the error.
            create: (payload: CreateInviteRequest, context?: HttpContext) => {
              noteOwned(context);
              return create(payload);
            },
            resend: (id: string, context?: HttpContext): unknown => {
              noteOwned(context);
              return resendInvite(id);
            },
            cancel: cancelInvite,
            invitableDrivers,
          },
        },
        {
          provide: SessionService,
          useValue: {
            getItem: vi.fn((key: string) =>
              key === 'selectedCompanyId'
                ? companyId
                : key === 'id'
                  ? ME
                  : key === 'selectedCompanyName'
                    ? companyName
                    : null,
            ),
            getUserId: vi.fn(() => ME),
            getCompanyRoleFromToken: vi.fn(() => tokenRole),
          },
        },
        {
          provide: NotificationService,
          useValue: { success, error: toast, warning: vi.fn(), info: vi.fn(), push: vi.fn() },
        },
      ],
    });
    // The page drops the link's params with `navigate`; the stub route cannot be resolved.
    if (query) vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(CompanyMembers);
    fixture.detectChanges();
    return fixture;
  }

  const host = (f: ComponentFixture<CompanyMembers>): HTMLElement => f.nativeElement as HTMLElement;
  const text = (f: ComponentFixture<CompanyMembers>): string => host(f).textContent ?? '';

  function rowOf(f: ComponentFixture<CompanyMembers>, name: string): HTMLElement {
    const row = Array.from(
      host(f).querySelectorAll<HTMLElement>('[data-member-row], [data-invite-row]'),
    ).find((el) => (el.textContent ?? '').includes(name));
    if (!row) throw new Error(`a linha de ${name} nao esta na tela`);
    return row;
  }

  function buttonByText(scope: ParentNode, label: string): HTMLButtonElement | undefined {
    return Array.from(scope.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      (b.textContent ?? '').includes(label),
    );
  }

  /** E-mails in the order the rows are on screen (card or table, members and invites). */
  function order(f: ComponentFixture<CompanyMembers>): string[] {
    return Array.from(
      host(f).querySelectorAll('[data-member-row], [data-invite-row]'),
    ).map(
      (r) =>
        (r.querySelector('[data-email]')?.textContent ?? r.textContent ?? '').match(
          /[\w.]+@empresa\.com\.br/,
        )?.[0] ?? '?',
    );
  }

  function search(f: ComponentFixture<CompanyMembers>, value: string): void {
    const input = host(f).querySelector<HTMLInputElement>('#members-search');
    if (!input) throw new Error('a busca nao esta na tela');
    input.value = value;
    input.dispatchEvent(new Event('input'));
    f.detectChanges();
  }

  /** Desktop: the two inline selects. */
  function choose(f: ComponentFixture<CompanyMembers>, which: 'access' | 'status', value: string): void {
    const select = host(f).querySelector<HTMLSelectElement>(`[data-filter-${which}]`);
    if (!select) throw new Error('o filtro ' + which + ' nao esta na tela');
    select.value = value;
    select.dispatchEvent(new Event('change'));
    f.detectChanges();
  }

  const count = (f: ComponentFixture<CompanyMembers>): string =>
    host(f).querySelector('[data-results]')?.textContent?.trim() ?? '';

  /** The open sheet (the actions sheet or the invite sheet), if any. */
  function sheet(f: ComponentFixture<CompanyMembers>): HTMLElement | null {
    return host(f).querySelector<HTMLElement>('app-members-sheet [role="dialog"]');
  }

  function confirmDialog(f: ComponentFixture<CompanyMembers>): HTMLElement {
    const dialog = host(f).querySelector<HTMLElement>('app-confirm-dialog [role="dialog"]');
    if (!dialog) throw new Error('a confirmacao nao esta na tela');
    return dialog;
  }

  function confirmButton(f: ComponentFixture<CompanyMembers>, label: string): HTMLButtonElement {
    const b = Array.from(confirmDialog(f).querySelectorAll('button')).find(
      (x) => (x.textContent ?? '').trim() === label,
    );
    if (!b) throw new Error('botao ' + label + ' nao esta na confirmacao');
    return b;
  }

  /** Phone path: kebab on the row -> actions sheet. `undefined` when the row has no kebab. */
  function openRowActions(f: ComponentFixture<CompanyMembers>, name: string): boolean {
    const kebab = rowOf(f, name).querySelector<HTMLButtonElement>(
      '[data-member-actions], [data-invite-actions]',
    );
    if (!kebab) return false;
    kebab.click();
    f.detectChanges();
    return true;
  }

  function startRemoval(f: ComponentFixture<CompanyMembers>, name: string): void {
    expect(openRowActions(f, name), `${name} nao tem acoes`).toBe(true);
    sheet(f)?.querySelector<HTMLButtonElement>('[data-remove-member]')?.click();
    f.detectChanges();
  }

  function openInvite(f: ComponentFixture<CompanyMembers>): HTMLElement {
    host(f).querySelector<HTMLButtonElement>('[data-invite-open]')?.click();
    f.detectChanges();
    const s = sheet(f);
    if (!s) throw new Error('a folha de convite nao abriu');
    return s;
  }

  function fill(f: ComponentFixture<CompanyMembers>, id: string, value: string): void {
    const input = host(f).querySelector<HTMLInputElement>('#' + id);
    if (!input) throw new Error('campo ' + id + ' nao existe');
    input.value = value;
    input.dispatchEvent(new Event('input'));
    f.detectChanges();
  }

  function goToManagerForm(f: ComponentFixture<CompanyMembers>): HTMLElement {
    const s = openInvite(f);
    s.querySelector<HTMLButtonElement>('[data-role-option="MANAGER"]')?.click();
    f.detectChanges();
    return sheet(f) as HTMLElement;
  }

  function submitManagerForm(f: ComponentFixture<CompanyMembers>): void {
    host(f).querySelector<HTMLFormElement>('#invite-manager-form')?.dispatchEvent(
      new Event('submit'),
    );
    f.detectChanges();
  }

  /** The big number of a KPI card (second paragraph: label, value, detail). */
  const kpi = (f: ComponentFixture<CompanyMembers>, k: string): string =>
    host(f).querySelector(`[data-kpi="${k}"] p:nth-child(2)`)?.textContent?.trim() ?? '';

  beforeEach(() => TestBed.resetTestingModule());

  // ================================================================ LISTING
  it('lista quem tem acesso, com nome, e-mail e papel em portugues', () => {
    const f = render('OWNER');
    expect(list).toHaveBeenCalledTimes(1);
    expect(inviteList).toHaveBeenCalledTimes(1);
    expect(text(f)).toContain('Dona Ana');
    expect(text(f)).toContain('bruno@empresa.com.br');
    // pt-BR labels from `companyRoleLabel`, never the raw enum.
    expect(text(f)).toContain('Dono');
    expect(text(f)).toContain('Gerenciador');
    expect(text(f)).toContain('Motorista');
    expect(text(f)).not.toContain('OWNER');
  });

  it('no celular sao cartoes, sem tabela; no desktop e tabela, sem cartoes', () => {
    const phone = render('OWNER');
    expect(host(phone).querySelectorAll('ul app-person-card')).toHaveLength(3);
    expect(host(phone).querySelector('table')).toBeNull();

    const desk = render('OWNER', { mobile: false });
    expect(host(desk).querySelector('app-person-card')).toBeNull();
    const rows = host(desk).querySelectorAll('table tbody tr[data-member-row]');
    expect(rows).toHaveLength(3);
    // Same data on both: name, e-mail, role, "Desde"/"Membro desde" date.
    expect(rows[0].textContent).toContain('Dona Ana');
    expect(rows[0].textContent).toContain('10/01/2026');
    expect(host(desk).querySelector('thead')?.textContent).toContain('Enviado em');
  });

  it('nao mostra "ultimo acesso": o payload de membros nao traz esse campo', () => {
    const f = render('OWNER');
    expect(text(f).toLowerCase()).not.toContain('último acesso');
  });

  it('empresa com um unico membro mostra a pessoa e o convite a convidar, nao uma lista vazia', () => {
    const f = render('OWNER', { roster: [{ ...owner, userId: ME }] });
    expect(rowOf(f, 'Dona Ana')).toBeDefined();
    const empty = host(f).querySelector('[data-empty]');
    expect(empty?.textContent).toContain('Só você tem acesso por enquanto.');
    // The empty state carries THE primary action, and the sticky bar steps aside.
    expect(buttonByText(empty as HTMLElement, 'Convidar pessoa')).toBeDefined();
    expect(host(f).querySelectorAll('[data-invite-open]')).toHaveLength(1);
    expect(text(f)).not.toContain('Ninguém mais tem');
  });

  // ================================================================ STATES
  it('carregando: esqueleto na altura real, nunca o texto "Carregando"', () => {
    const f = render('OWNER', { listImpl: () => NEVER, invitesNever: true });
    expect(host(f).querySelectorAll('[data-skeleton]')).toHaveLength(3);
    expect(host(f).querySelector('[aria-label="Resumo da equipe"]')?.getAttribute('aria-busy')).toBe(
      'true',
    );
    expect(host(f).querySelector('app-person-card')).toBeNull();
    expect(text(f)).not.toContain('Carregando');
  });
  it('erro ao carregar: banner com Tentar novamente, que recarrega as duas fontes', () => {
    const f = render('MANAGER', { listImpl: () => throwError(() => error(500)) });
    const banner = host(f).querySelector('app-alert-banner [role="alert"]');
    expect(banner).not.toBeNull();
    expect(host(f).querySelector('app-person-card')).toBeNull();
    const retry = host(f).querySelector<HTMLButtonElement>('[data-retry]');
    expect(retry?.textContent).toContain('Tentar novamente');
    retry?.click();
    f.detectChanges();
    expect(list).toHaveBeenCalledTimes(2);
    expect(inviteList).toHaveBeenCalledTimes(2);
  });

  it('403 na listagem explica de quem e a tela, sem erro cru', () => {
    const f = render('MANAGER', { listImpl: () => throwError(() => error(403)) });
    expect(text(f)).toContain('podem ver quem tem acesso');
  });

  // ================================================================ ONE LIST
  const self: CompanyMemberResponse = { ...owner, userId: ME };
  const allInvites = [pendingInvite, driverInvite, expiredInvite];

  it('UMA lista so, sem abas: voce, membros por nome, convites expirados e depois pendentes', () => {
    const roster = [driver, manager, self];
    const expected = [
      'ana@empresa.com.br',
      'bruno@empresa.com.br',
      'caio@empresa.com.br',
      'expirada@empresa.com.br',
      'convidada@empresa.com.br',
      'motorista.novo@empresa.com.br',
    ];
    const phone = render('OWNER', { roster, invites: allInvites });
    expect(host(phone).querySelector('[role="radiogroup"]')).toBeNull();
    expect(order(phone)).toEqual(expected);
    const desk = render('OWNER', { roster, invites: allInvites, mobile: false });
    expect(order(desk)).toEqual(expected);
    expect(host(desk).querySelector('h2')?.textContent).toContain('Lista');
  });

  it('cada linha traz o seu status: Ativo, Convite enviado ou Expirado, em cores diferentes', () => {
    const f = render('OWNER', { roster: [owner, manager], invites: [pendingInvite, expiredInvite] });
    const chip = (who: string): HTMLElement =>
      rowOf(f, who).querySelector<HTMLElement>('[data-status-chip]') as HTMLElement;
    expect(chip('Dona Ana').textContent?.trim()).toBe('Ativo');
    expect(chip('convidada@').textContent?.trim()).toBe('Convite enviado');
    expect(chip('expirada@').textContent?.trim()).toBe('Expirado');
    expect(chip('Dona Ana').className).toContain('success');
    expect(chip('convidada@').className).toContain('amber');
    expect(chip('expirada@').className).toContain('rose');
    expect(host(f).innerHTML).not.toMatch(/\b(bg|text|border)-red-/);
  });

  it('membro e convidado na mesma lista: o convite diz quando expira, o membro diz desde quando', () => {
    const f = render('OWNER', { roster: [owner, manager], invites: [pendingInvite] });
    expect(rowOf(f, 'Dona Ana').textContent).toContain('10/01/2026');
    expect(rowOf(f, 'convidada@empresa.com.br').textContent).toContain('Expira em 6 dias');
    expect(rowOf(f, 'convidada@empresa.com.br').textContent).toContain('01/10/2026');
  });

  it('desktop: colunas pedidas, e-mail cortado com reticencias (endereco inteiro no title), aceite do convite e traco no membro', () => {
    const f = render('OWNER', {
      roster: [owner],
      invites: [{ ...pendingInvite, email: 'um.endereco.bem.comprido@empresa.com.br' }, expiredInvite],
      mobile: false,
    });
    const heads = Array.from(host(f).querySelectorAll('thead th')).map((h) =>
      (h.textContent ?? '').trim(),
    );
    expect(heads).toEqual([
      'Nome',
      'E-mail',
      'Nível de acesso',
      'Status',
      'Enviado em',
      'Aceite',
      'Ações',
    ]);
    const email = rowOf(f, 'um.endereco').querySelector<HTMLElement>('[data-email]') as HTMLElement;
    expect(email.textContent?.trim()).toBe('um.endereco.bem.comprido@empresa.com.br');
    const clipped = email.querySelector<HTMLElement>('.truncate') as HTMLElement;
    expect(clipped.getAttribute('title')).toBe('um.endereco.bem.comprido@empresa.com.br');
    const cells = (who: string): string[] =>
      Array.from(rowOf(f, who).querySelectorAll('td')).map((c) => (c.textContent ?? '').trim());
    expect(cells('Dona Ana')[5]).toBe('—');
    expect(cells('um.endereco')[5]).toBe('Expira em 6 dias');
    expect(cells('expirada@')[5]).toBe('Expirado');
  });

  it('convite ACEITO nao vira linha: a pessoa aparece UMA vez, como membro', () => {
    const f = render('OWNER', { roster: [owner, manager], invites: [acceptedInvite] });
    expect(host(f).querySelectorAll('[data-invite-row]')).toHaveLength(0);
    const rows = Array.from(host(f).querySelectorAll('[data-member-row]')).filter((r) =>
      (r.textContent ?? '').includes('bruno@empresa.com.br'),
    );
    expect(rows).toHaveLength(1);
  });

  it('quem ja e membro e tem convite pendente aparece UMA vez, como membro (sem caixa nem espaco)', () => {
    const dup = { ...pendingInvite, email: '  BRUNO@Empresa.COM.BR ' };
    const f = render('OWNER', { roster: [owner, manager], invites: [dup] });
    expect(host(f).querySelectorAll('[data-invite-row]')).toHaveLength(0);
  });

  it('convites: expirado vem antes de pendente', () => {
    const f = render('OWNER', { invites: [pendingInvite, expiredInvite] });
    const labels = Array.from(host(f).querySelectorAll('[data-invite-row]')).map((r) =>
      r.querySelector('[data-validity]')?.textContent?.trim(),
    );
    expect(labels).toEqual(['Expirado', 'Expira em 6 dias']);
  });

  it('validade: expirado e pendente nao tem a mesma cor de texto', () => {
    const f = render('OWNER', { invites: [pendingInvite, expiredInvite] });
    const tone = (who: string): string =>
      rowOf(f, who).querySelector('[data-validity]')?.className ?? '';
    expect(tone('expirada@')).not.toBe(tone('convidada@'));
    expect(tone('expirada@')).toContain('rose');
  });

  it('nome do convidado aparece quando a API manda; senao o e-mail e o titulo', () => {
    const f = render('OWNER', { invites: [{ ...pendingInvite, name: 'Patrícia Souza' }] });
    const row = rowOf(f, 'Patrícia Souza');
    expect(row.textContent).toContain('convidada@empresa.com.br');
  });

  // ================================================================ DELIVERY (optional field)
  it('sem `emailDelivery` nao ha chip de entrega nenhum — a tela nao adivinha "Enviado"', () => {
    const phone = render('OWNER', { invites: [pendingInvite] });
    expect(host(phone).querySelector('[data-delivery-chip]')).toBeNull();
    expect(text(phone)).not.toContain('Falha no envio');

    const desk = render('OWNER', { invites: [pendingInvite], mobile: false });
    expect(host(desk).querySelector('[data-delivery-chip]')).toBeNull();
  });

  it('com `emailDelivery`: E-mail enviado / Falha no envio, e falha ganha Reenviar na linha', () => {
    const sent = { ...pendingInvite, emailDelivery: 'SENT' as const };
    const failed = { ...driverInvite, emailDelivery: 'FAILED' as const };
    const f = render('OWNER', { invites: [sent, failed] });
    expect(rowOf(f, 'convidada@').querySelector('[data-delivery-chip]')?.textContent).toContain(
      'E-mail enviado',
    );
    expect(rowOf(f, 'convidada@').querySelector('[data-inline-resend]')).toBeNull();
    const bad = rowOf(f, 'motorista.novo@');
    expect(bad.querySelector('[data-delivery-chip]')?.textContent).toContain('Falha no envio');
    bad.querySelector<HTMLButtonElement>('[data-inline-resend]')?.click();
    f.detectChanges();
    expect(resendInvite).toHaveBeenCalledWith('inv-4');

    const desk = render('OWNER', { invites: [sent], mobile: false });
    expect(rowOf(desk, 'convidada@').querySelector('[data-delivery-chip]')?.textContent).toContain(
      'E-mail enviado',
    );
  });

  // ================================================================ REMOVE
  /** The confirmation exists for the REMOVED person, who loses access and is not clicking. */
  it('remover NAO chama o servidor: abre a confirmacao, que nomeia quem e fala em perder acesso', () => {
    const f = render('OWNER');
    startRemoval(f, 'Motorista Caio');
    expect(remove).not.toHaveBeenCalled();
    const dialog = confirmDialog(f).textContent ?? '';
    expect(dialog).toContain('Motorista Caio');
    expect(dialog).toContain('perde o acesso');
    expect(dialog).not.toContain('apagad');
  });

  it('a folha de acoes diz quem e e traz a nota de troca de nivel', () => {
    const f = render('OWNER');
    openRowActions(f, 'Motorista Caio');
    const s = sheet(f);
    expect(s?.textContent).toContain('caio@empresa.com.br');
    expect(s?.textContent).toContain('Para mudar o nível de acesso, remova e convide de novo.');
    expect(s?.textContent).not.toContain('Alterar papel');
  });

  it('confirmar remove de fato, pelo userId, e avisa', () => {
    const f = render('OWNER');
    startRemoval(f, 'Motorista Caio');
    confirmButton(f, 'Remover acesso').click();
    f.detectChanges();
    expect(remove).toHaveBeenCalledWith('user-motorista');
    expect(success).toHaveBeenCalledWith('Motorista Caio perdeu o acesso a esta empresa.');
  });

  it('cancelar a confirmacao nao remove ninguem', () => {
    const f = render('OWNER');
    startRemoval(f, 'Motorista Caio');
    confirmButton(f, 'Manter acesso').click();
    f.detectChanges();
    expect(remove).not.toHaveBeenCalled();
  });

  it('no desktop o menu da linha leva a mesma confirmacao', () => {
    const f = render('OWNER', { mobile: false });
    const row = rowOf(f, 'Motorista Caio');
    row.querySelector<HTMLButtonElement>('app-actions-menu button[aria-haspopup="menu"]')?.click();
    f.detectChanges();
    const item = row.querySelector<HTMLButtonElement>('[role="menuitem"][data-remove-member]');
    expect(item?.textContent).toContain('Remover acesso');
    item?.click();
    f.detectChanges();
    confirmButton(f, 'Remover acesso').click();
    f.detectChanges();
    expect(remove).toHaveBeenCalledWith('user-motorista');
  });

  // -------------------------------------------------- the three backend locks
  it('o ULTIMO dono nao tem acao de sair, e a linha diz por que (sem mandar promover ninguem)', () => {
    const f = render('OWNER', { roster: [{ ...owner, userId: ME }, manager] });
    const row = rowOf(f, 'Dona Ana');
    expect(openRowActions(f, 'Dona Ana')).toBe(false);
    expect(row.textContent).toContain('único dono desta empresa');
    expect(row.textContent).not.toContain('Promova');

    const desk = render('OWNER', { roster: [{ ...owner, userId: ME }, manager], mobile: false });
    expect(rowOf(desk, 'Dona Ana').querySelector('app-actions-menu')).toBeNull();
  });

  /** Two ACTIVE owners: the backend lets one leave. The lock is the COUNT, not the role. */
  it('com DOIS donos, o dono pode sair — a trava e a contagem, nao o papel', () => {
    const other = { ...owner, userId: 'owner-2', name: 'Dono Carlos' };
    const f = render('OWNER', { roster: [{ ...owner, userId: ME }, other] });
    startRemoval(f, 'Dona Ana');
    expect(confirmDialog(f).textContent).toContain('Sair desta empresa');
  });

  it('o gerente pode remover o PROPRIO acesso, e o verbo e Sair', () => {
    const f = render('MANAGER', { roster: [owner, { ...manager, userId: ME }] });
    expect(openRowActions(f, 'Gerente Bruno')).toBe(true);
    expect(sheet(f)?.querySelector('[data-remove-member]')?.textContent).toContain(
      'Sair desta empresa',
    );
  });

  /** Locks 1 and 2: OWNER cannot be removed by anyone else — the TARGET's role decides. */
  it('a linha do DONO nao e removivel por outra pessoa: sem acao, com o motivo', () => {
    const f = render('MANAGER', { roster: [owner, { ...manager, userId: ME }] });
    expect(openRowActions(f, 'Dona Ana')).toBe(false);
    expect(rowOf(f, 'Dona Ana').textContent).toContain('O dono não pode ser removido.');
  });

  /** Counterweight: without it, a screen that hides EVERY action passes the three above. */
  it('quem PODE ser removido tem a acao — a trava nao apagou a acao de todo mundo', () => {
    const f = render('OWNER');
    expect(rowOf(f, 'Motorista Caio').querySelector('[data-member-actions]')).not.toBeNull();
    expect(rowOf(f, 'Gerente Bruno').querySelector('[data-member-actions]')).not.toBeNull();
  });

  it('a saida propria fala na segunda pessoa e avisa que so quem fica pode reconvidar', () => {
    const f = render('MANAGER', { roster: [owner, { ...manager, userId: ME }] });
    startRemoval(f, 'Gerente Bruno');
    expect(confirmDialog(f).textContent).toContain('Você perde o acesso');
    expect(confirmDialog(f).textContent).toContain('só quem ficou pode te convidar');
  });

  it('remover OUTRA pessoa fala dela, na terceira pessoa', () => {
    const f = render('OWNER', { roster: [{ ...owner, userId: ME }, manager] });
    startRemoval(f, 'Gerente Bruno');
    expect(confirmDialog(f).textContent).toContain('Gerente Bruno perde o acesso');
  });

  // -------------------------------------------------- the driver never gets in
  it('motorista nao ve o roster e NAO chama o servidor', () => {
    const f = render('DRIVER');
    expect(list).not.toHaveBeenCalled();
    expect(inviteList).not.toHaveBeenCalled();
    expect(text(f)).toContain('do dono e dos gerenciadores');
    expect(text(f)).not.toContain('Dona Ana');
    expect(host(f).querySelector('[data-invite-open]')).toBeNull();
  });

  it('papel nulo tambem nao entra — omissao nao vira permissao', () => {
    render(null);
    expect(list).not.toHaveBeenCalled();
  });

  // -------------------------------------------------- removal errors
  it('409 na remocao fala do ultimo dono, nao de permissao', () => {
    const f = render('OWNER');
    remove.mockReturnValue(throwError(() => error(409)));
    startRemoval(f, 'Motorista Caio');
    confirmButton(f, 'Remover acesso').click();
    f.detectChanges();
    expect(text(f)).toContain('ficaria sem dono');
  });

  /** The backend 404 is ambiguous on purpose; the copy does not claim which cause. */
  it('404 na remocao nao afirma a causa e pede para atualizar a lista', () => {
    const f = render('OWNER');
    remove.mockReturnValue(throwError(() => error(404)));
    startRemoval(f, 'Motorista Caio');
    confirmButton(f, 'Remover acesso').click();
    f.detectChanges();
    expect(text(f)).toContain('já não tem acesso');
    expect(text(f)).toContain('Atualize a lista');
  });

  it('nao ha botao Atualizar, nem no celular nem no desktop: a lista se atualiza sozinha', () => {
    for (const mobile of [true, false]) {
      const f = render('OWNER', { mobile });
      expect(host(f).querySelector('[data-refresh]')).toBeNull();
      expect(buttonByText(host(f), 'Atualizar')).toBeUndefined();
    }
  });

  // ================================================================ AUTO REFRESH
  describe('atualizacao automatica', () => {
    let hidden = false;

    /** Tab visibility is read from `document.hidden`; jsdom has no real tab to hide. */
    function setHidden(value: boolean): void {
      hidden = value;
      document.dispatchEvent(new Event('visibilitychange'));
    }

    const tick = (f: ComponentFixture<CompanyMembers>, ms: number): void => {
      vi.advanceTimersByTime(ms);
      f.detectChanges();
    };

    beforeEach(() => {
      hidden = false;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
      delete (document as unknown as { hidden?: boolean }).hidden;
    });

    it('com convite PENDENTE e a aba visivel, rele as DUAS fontes a cada ciclo', () => {
      const f = render('OWNER', { roster: [owner], invites: [pendingInvite] });
      expect(list).toHaveBeenCalledTimes(1);
      expect(inviteList).toHaveBeenCalledTimes(1);

      tick(f, MEMBERS_AUTO_REFRESH_MS - 1);
      expect(list).toHaveBeenCalledTimes(1);

      tick(f, 1);
      expect(list).toHaveBeenCalledTimes(2);
      expect(inviteList).toHaveBeenCalledTimes(2);

      tick(f, MEMBERS_AUTO_REFRESH_MS);
      expect(list).toHaveBeenCalledTimes(3);
      expect(inviteList).toHaveBeenCalledTimes(3);
    });

    it('sem convite pendente a tela fica quieta: nenhuma chamada a cada ciclo', () => {
      // An expired invite is not waiting to be accepted, so it does not keep the poll alive.
      const f = render('OWNER', { roster: [owner, manager], invites: [expiredInvite] });
      tick(f, MEMBERS_AUTO_REFRESH_MS * 4);
      expect(list).toHaveBeenCalledTimes(1);
      expect(inviteList).toHaveBeenCalledTimes(1);
    });

    it('aba oculta nao rele; ao voltar, rele uma vez e retoma o ciclo', () => {
      const f = render('OWNER', { roster: [owner], invites: [pendingInvite] });
      setHidden(true);
      tick(f, MEMBERS_AUTO_REFRESH_MS * 4);
      expect(list).toHaveBeenCalledTimes(1);
      expect(inviteList).toHaveBeenCalledTimes(1);

      setHidden(false);
      expect(list).toHaveBeenCalledTimes(2);
      expect(inviteList).toHaveBeenCalledTimes(2);

      tick(f, MEMBERS_AUTO_REFRESH_MS);
      expect(list).toHaveBeenCalledTimes(3);
    });

    it('ao recuperar o foco da janela rele, mesmo sem convite pendente', () => {
      const f = render('OWNER', { roster: [owner, manager] });
      window.dispatchEvent(new Event('focus'));
      f.detectChanges();
      expect(list).toHaveBeenCalledTimes(2);
      expect(inviteList).toHaveBeenCalledTimes(2);
    });

    it('convite aceito vira membro e o KPI de pendentes cai, sem nenhuma acao da pessoa', () => {
      let reads = 0;
      const f = render('OWNER', {
        listImpl: () => {
          reads += 1;
          return of(reads === 1 ? [owner] : [owner, manager]);
        },
        invitesImpl: () =>
          reads <= 1 ? [pendingInvite] : [{ ...pendingInvite, status: 'ACCEPTED' }],
      });
      expect(kpi(f, 'total')).toBe('1');
      expect(kpi(f, 'pending')).toBe('1');
      expect(text(f)).not.toContain('Gerente Bruno');

      tick(f, MEMBERS_AUTO_REFRESH_MS);
      expect(kpi(f, 'total')).toBe('2');
      expect(kpi(f, 'pending')).toBe('0');
      expect(text(f)).toContain('Gerente Bruno');

      // Nothing is waiting any more, so the poll stops by itself.
      tick(f, MEMBERS_AUTO_REFRESH_MS * 4);
      expect(list).toHaveBeenCalledTimes(2);
    });

    it('a releitura e silenciosa: sem esqueleto, sem aviso e sem toast, mesmo se falhar', () => {
      let reads = 0;
      const f = render('OWNER', {
        invites: [pendingInvite],
        listImpl: () => {
          reads += 1;
          return reads === 1 ? of([owner, manager]) : throwError(() => error(500));
        },
      });
      expect(text(f)).toContain('Gerente Bruno');

      tick(f, MEMBERS_AUTO_REFRESH_MS);
      expect(list).toHaveBeenCalledTimes(2);
      expect(host(f).querySelector('app-alert-banner [role="alert"]')).toBeNull();
      expect(host(f).querySelector('[data-skeleton]')).toBeNull();
      // The last good rows are still the ones on screen.
      expect(text(f)).toContain('Gerente Bruno');
      expect(success).not.toHaveBeenCalled();
    });

    it('nao compete com uma acao em andamento sobre uma linha', () => {
      const f = render('OWNER', { invites: [pendingInvite] });
      resendInvite.mockReturnValue(NEVER);
      openRowActions(f, 'convidada@empresa.com.br');
      sheet(f)?.querySelector<HTMLButtonElement>('[data-resend-invite]')?.click();
      f.detectChanges();
      expect(resendInvite).toHaveBeenCalledTimes(1);
      const before = list.mock.calls.length;

      tick(f, MEMBERS_AUTO_REFRESH_MS * 2);
      expect(list).toHaveBeenCalledTimes(before);
    });

    it('ao destruir a tela o ciclo e os ouvintes morrem: nada mais e chamado', () => {
      const f = render('OWNER', { roster: [owner], invites: [pendingInvite] });
      f.destroy();
      vi.advanceTimersByTime(MEMBERS_AUTO_REFRESH_MS * 3);
      window.dispatchEvent(new Event('focus'));
      setHidden(false);
      expect(list).toHaveBeenCalledTimes(1);
      expect(inviteList).toHaveBeenCalledTimes(1);
    });

    it('motorista nao ve o roster: nem a carga nem o ciclo chamam o servidor', () => {
      const f = render('DRIVER', { roster: [owner], invites: [pendingInvite] });
      tick(f, MEMBERS_AUTO_REFRESH_MS * 2);
      window.dispatchEvent(new Event('focus'));
      expect(list).not.toHaveBeenCalled();
      expect(inviteList).not.toHaveBeenCalled();
    });
  });

  // ================================================================ INVITE ROW ACTIONS
  it('convite oferece reenviar e cancelar (folha no celular), e nao remover acesso', () => {
    const f = render('OWNER', { roster: [owner], invites: [pendingInvite] });
    openRowActions(f, 'convidada@empresa.com.br');
    const s = sheet(f) as HTMLElement;
    expect(s.querySelector('[data-resend-invite]')?.textContent).toContain('Reenviar convite');
    expect(s.querySelector('[data-cancel-invite]')?.textContent).toContain('Cancelar convite');
    expect(s.querySelector('[data-remove-member]')).toBeNull();
  });

  /** Measured on the backend: resend accepts PENDING and EXPIRED; cancel refuses ACCEPTED only. */
  it('convite EXPIRADO tambem tem as duas acoes, e Reenviar fica a vista na linha', () => {
    const f = render('OWNER', { roster: [owner], invites: [expiredInvite] });
    expect(rowOf(f, 'expirada@').querySelector('[data-inline-resend]')).not.toBeNull();
    openRowActions(f, 'expirada@');
    expect(sheet(f)?.querySelector('[data-resend-invite]')).not.toBeNull();
    expect(sheet(f)?.querySelector('[data-cancel-invite]')).not.toBeNull();
  });

  it('reenviar chama pelo id do CONVITE, avisa que o link anterior morreu e rele so os convites', () => {
    const f = render('OWNER', { roster: [owner], invites: [expiredInvite] });
    openRowActions(f, 'expirada@');
    sheet(f)?.querySelector<HTMLButtonElement>('[data-resend-invite]')?.click();
    f.detectChanges();
    expect(resendInvite).toHaveBeenCalledWith('inv-2');
    expect(success).toHaveBeenCalledWith(expect.stringContaining('link anterior deixou de valer'));
    expect(inviteList).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenCalledTimes(1);
    expect(sheet(f)).toBeNull();
  });

  it('cancelar convite so chama o servidor depois da confirmacao', () => {
    const f = render('OWNER', { roster: [owner], invites: [pendingInvite] });
    openRowActions(f, 'convidada@');
    sheet(f)?.querySelector<HTMLButtonElement>('[data-cancel-invite]')?.click();
    f.detectChanges();
    expect(cancelInvite).not.toHaveBeenCalled();
    confirmButton(f, 'Cancelar convite').click();
    f.detectChanges();
    expect(cancelInvite).toHaveBeenCalledWith('inv-1');
  });

  it('no desktop: Reenviar e Cancelar no menu da linha', () => {
    const f = render('OWNER', { roster: [owner], invites: [pendingInvite], mobile: false });
    const row = rowOf(f, 'convidada@');
    row.querySelector<HTMLButtonElement>('app-actions-menu button[aria-haspopup="menu"]')?.click();
    f.detectChanges();
    const items = Array.from(row.querySelectorAll('[role="menuitem"]')).map((b) =>
      (b.textContent ?? '').trim(),
    );
    expect(items).toEqual([
      'Reenviar convite',
      'Copiar link',
      'Enviar pelo WhatsApp',
      'Cancelar convite',
    ]);
  });

  it('410 fala em EXPIRADO e aponta o reenvio; 404 fala em inexistente e aponta a recarga', () => {
    const f = render('OWNER', { roster: [owner], invites: [pendingInvite] });
    const resend = (): void => {
      openRowActions(f, 'convidada@');
      sheet(f)?.querySelector<HTMLButtonElement>('[data-resend-invite]')?.click();
      f.detectChanges();
    };
    resendInvite.mockReturnValue(throwError(() => error(410)));
    resend();
    expect(text(f)).toContain('expirou');
    expect(text(f)).toContain('Reenviar convite para enviar um novo');
    expect(text(f)).not.toContain('já não existe');

    resendInvite.mockReturnValue(throwError(() => error(404)));
    resend();
    expect(text(f)).toContain('já não existe');
    expect(text(f)).toContain('convide a pessoa de novo');
    expect(text(f)).not.toContain('expirou');
  });

  it('409 no cancelamento diz que o convite JA FOI USADO, e pede recarga', () => {
    const f = render('OWNER', { roster: [owner], invites: [pendingInvite] });
    cancelInvite.mockReturnValue(throwError(() => error(409)));
    openRowActions(f, 'convidada@');
    sheet(f)?.querySelector<HTMLButtonElement>('[data-cancel-invite]')?.click();
    f.detectChanges();
    confirmButton(f, 'Cancelar convite').click();
    f.detectChanges();
    expect(text(f)).toContain('já foi utilizado');
    expect(text(f)).toContain('Atualize a lista');
  });

  // -------------------------------------------------- manager caller and invites
  it('GERENTE age sobre QUALQUER convite: o de gerenciador e o de motorista tem acoes, sem motivo de trava', () => {
    const f = render('MANAGER', {
      roster: [owner, { ...manager, userId: ME }],
      invites: [pendingInvite, driverInvite, expiredInvite],
    });
    for (const email of ['convidada@', 'motorista.novo@', 'expirada@']) {
      const row = rowOf(f, email);
      expect(row.querySelector('[data-invite-actions]'), email).not.toBeNull();
      expect(row.textContent, email).not.toContain('Só o dono');
    }
  });

  it('GERENTE reenvia e cancela convite de GERENCIADOR de outra pessoa, pelo id do convite', () => {
    const f = render('MANAGER', {
      roster: [owner, { ...manager, userId: ME }],
      invites: [pendingInvite, expiredInvite],
    });
    expect(openRowActions(f, 'expirada@')).toBe(true);
    sheet(f)?.querySelector<HTMLButtonElement>('[data-resend-invite]')?.click();
    f.detectChanges();
    expect(resendInvite).toHaveBeenCalledWith('inv-2');

    expect(openRowActions(f, 'convidada@')).toBe(true);
    sheet(f)?.querySelector<HTMLButtonElement>('[data-cancel-invite]')?.click();
    f.detectChanges();
    expect(cancelInvite).not.toHaveBeenCalled();
    confirmButton(f, 'Cancelar convite').click();
    f.detectChanges();
    expect(cancelInvite).toHaveBeenCalledWith('inv-1');
  });

  /**
   * The invite rule moved; the member rule did not. Same render, both rows: if the invite
   * change had leaked into `toMemberRow`, the owner row would grow an action here.
   */
  it('GERENTE com convite de gerenciador agindo: o DONO continua sem acao de remover', () => {
    const f = render('MANAGER', {
      roster: [owner, { ...manager, userId: ME }, driver],
      invites: [pendingInvite],
    });
    expect(rowOf(f, 'convidada@').querySelector('[data-invite-actions]')).not.toBeNull();
    expect(openRowActions(f, 'Dona Ana')).toBe(false);
    expect(rowOf(f, 'Dona Ana').textContent).toContain('O dono não pode ser removido.');
    // The other members keep exactly the removal the backend allows a manager.
    expect(rowOf(f, 'Motorista Caio').querySelector('[data-member-actions]')).not.toBeNull();
  });

  it('DONO age sobre qualquer convite', () => {
    const f = render('OWNER', { invites: [pendingInvite, driverInvite] });
    expect(rowOf(f, 'convidada@').querySelector('[data-invite-actions]')).not.toBeNull();
    expect(rowOf(f, 'motorista.novo@').querySelector('[data-invite-actions]')).not.toBeNull();
  });

  // ================================================================ KPIs
  it('o resumo: total com acesso, gestao, motoristas e convites PENDENTES, com o detalhe dos expirados', () => {
    const f = render('OWNER', {
      roster: [owner, manager, driver],
      invites: [pendingInvite, expiredInvite, acceptedInvite],
    });
    expect(kpi(f, 'total')).toBe('3');
    expect(kpi(f, 'management')).toBe('2');
    expect(kpi(f, 'drivers')).toBe('1');
    // Expired was sent too but is not waiting; the list shows it, the number does not count it.
    expect(kpi(f, 'pending')).toBe('1');
    const strip = host(f).querySelector('[aria-label="Resumo da equipe"]')?.textContent ?? '';
    expect(strip).toContain('com acesso à empresa');
    expect(strip).toContain('dono e gerenciadores');
    expect(strip).toContain('com acesso pelo celular');
    expect(strip).toContain('Convites pendentes');
    expect(host(f).querySelector('[data-kpi="pending"] [data-kpi-detail]')?.textContent?.trim()).toBe(
      '1 expirado para reenviar',
    );
    expect(host(f).querySelector('[aria-label="Resumo da equipe"]')?.className).toContain(
      'grid-cols-2',
    );
  });

  it('sem convite expirado o detalhe nao inventa urgencia', () => {
    const f = render('OWNER', { invites: [pendingInvite] });
    const detail = host(f).querySelector('[data-kpi="pending"] [data-kpi-detail]');
    expect(detail?.textContent).toContain('aguardando aceite');
    expect(detail?.textContent).not.toContain('expirado');
  });

  it('os quatro KPIs sao o KpiCard do Dashboard, nas variantes que ele ja tem', () => {
    const f = render('OWNER', { invites: [pendingInvite] });
    const card = (k: string): HTMLElement => {
      const el = host(f).querySelector<HTMLElement>(`[data-kpi="${k}"]`);
      if (!el) throw new Error('KPI ' + k + ' nao esta na tela');
      return el;
    };
    for (const k of ['total', 'management', 'drivers', 'pending']) {
      expect(card(k).hasAttribute('app-kpi-card'), k).toBe(true);
      expect(card(k).className, k).toContain('rounded-2xl');
    }
    // Orange fill, dark-green fill, green fill, white card: the Dashboard strip's palette.
    expect(card('total').className).toContain('bg-primary-500');
    expect(card('management').className).toContain('bg-emerald-700');
    expect(card('drivers').className).toContain('bg-emerald-600');
    expect(card('pending').className).toContain('bg-surface');
    expect(card('pending').className).toContain('border-gray-200');
    // The mint card of the first version is gone.
    expect(
      host(f).querySelector('[aria-label="Resumo da equipe"] [class*="bg-success-100"]'),
    ).toBeNull();
    // Filled cards carry white text; the white card does not.
    expect(card('total').className).toContain('text-white');
    expect(card('pending').className).not.toContain('text-white');
  });

  it('o cartao Lista nao tem icone ao lado do titulo, carregando ou carregado', () => {
    for (const loading of [true, false]) {
      const f = loading
        ? render('OWNER', { listImpl: () => NEVER, invitesNever: true })
        : render('OWNER');
      const title = host(f).querySelector('app-page-card h2');
      expect(title?.textContent).toContain('Lista');
      expect(title?.parentElement?.querySelector('[cardIcon], app-members-icon, svg')).toBeNull();
    }
  });

  // ================================================================ SEARCH AND FILTERS
  const jose: CompanyMemberResponse = {
    userId: 'user-jose',
    name: 'José Álvares',
    email: 'jose@empresa.com.br',
    role: 'DRIVER',
    memberSince: '2026-06-01T12:00:00Z',
  };
  const fullRoster = [self, manager, driver, jose];

  it('busca por NOME, sem diferenca de caixa nem de acento', () => {
    const f = render('OWNER', { roster: fullRoster, invites: allInvites, mobile: false });
    search(f, 'JOSE');
    expect(order(f)).toEqual(['jose@empresa.com.br']);
    search(f, 'alvares');
    expect(order(f)).toEqual(['jose@empresa.com.br']);
    search(f, 'José');
    expect(order(f)).toEqual(['jose@empresa.com.br']);
    search(f, '  bruno ');
    expect(order(f)).toEqual(['bruno@empresa.com.br']);
  });

  it('busca por E-MAIL, inclusive de convite sem nome', () => {
    const f = render('OWNER', { roster: fullRoster, invites: allInvites });
    search(f, 'CONVIDADA@');
    expect(order(f)).toEqual(['convidada@empresa.com.br']);
    search(f, 'motorista.novo');
    expect(order(f)).toEqual(['motorista.novo@empresa.com.br']);
  });

  it('filtro de Acesso: cada papel separa membros E convites do papel', () => {
    const f = render('OWNER', { roster: fullRoster, invites: allInvites, mobile: false });
    choose(f, 'access', 'DRIVER');
    expect(order(f)).toEqual([
      'jose@empresa.com.br',
      'caio@empresa.com.br',
      'motorista.novo@empresa.com.br',
    ]);
    choose(f, 'access', 'MANAGER');
    expect(order(f)).toEqual([
      'bruno@empresa.com.br',
      'expirada@empresa.com.br',
      'convidada@empresa.com.br',
    ]);
    choose(f, 'access', 'OWNER');
    expect(order(f)).toEqual(['ana@empresa.com.br']);
    choose(f, 'access', '');
    expect(order(f)).toHaveLength(7);
  });

  it('filtro de Status: Ativo, Convite enviado e Expirado separam membros de convites', () => {
    const f = render('OWNER', { roster: fullRoster, invites: allInvites, mobile: false });
    choose(f, 'status', 'ACTIVE');
    expect(order(f)).toEqual([
      'ana@empresa.com.br',
      'bruno@empresa.com.br',
      'jose@empresa.com.br',
      'caio@empresa.com.br',
    ]);
    choose(f, 'status', 'PENDING');
    expect(order(f)).toEqual(['convidada@empresa.com.br', 'motorista.novo@empresa.com.br']);
    choose(f, 'status', 'EXPIRED');
    expect(order(f)).toEqual(['expirada@empresa.com.br']);
    choose(f, 'status', '');
    expect(order(f)).toHaveLength(7);
  });

  it('o Status oferece so o que a tela deriva hoje (sem "Cadastro incompleto")', () => {
    const f = render('OWNER', { mobile: false });
    const labels = Array.from(
      host(f).querySelectorAll('[data-filter-status] option'),
    ).map((o) => (o.textContent ?? '').trim());
    expect(labels).toEqual([
      'Status: Todos',
      'Status: Ativo',
      'Status: Convite enviado',
      'Status: Expirado',
    ]);
    const access = Array.from(host(f).querySelectorAll('[data-filter-access] option')).map((o) =>
      (o.textContent ?? '').trim(),
    );
    expect(access).toEqual([
      'Acesso: Todos',
      'Acesso: Dono',
      'Acesso: Gerenciador',
      'Acesso: Motorista',
      'Acesso: Proprietário',
    ]);
  });

  it('filtros combinados: busca + Acesso + Status, e o contador de resultados acompanha', () => {
    const f = render('OWNER', { roster: fullRoster, invites: allInvites, mobile: false });
    expect(count(f)).toBe('7 resultados');
    choose(f, 'status', 'PENDING');
    choose(f, 'access', 'MANAGER');
    expect(order(f)).toEqual(['convidada@empresa.com.br']);
    expect(count(f)).toBe('1 resultado');
    search(f, 'convidada');
    expect(order(f)).toEqual(['convidada@empresa.com.br']);
    search(f, 'caio');
    expect(order(f)).toEqual([]);
    expect(count(f)).toBe('0 resultados');
  });

  it('desktop: "Limpar filtros" so aparece com filtro ativo e devolve a lista inteira', () => {
    const f = render('OWNER', { roster: fullRoster, invites: allInvites, mobile: false });
    expect(host(f).querySelector('[data-clear-filters]')).toBeNull();
    choose(f, 'status', 'EXPIRED');
    search(f, 'expirada');
    const clear = host(f).querySelector<HTMLButtonElement>('[data-clear-filters]');
    expect(clear?.textContent).toContain('Limpar filtros');
    clear?.click();
    f.detectChanges();
    expect(order(f)).toHaveLength(7);
    expect(host(f).querySelector<HTMLInputElement>('#members-search')?.value).toBe('');
    expect(host(f).querySelector<HTMLSelectElement>('[data-filter-status]')?.value).toBe('');
    expect(host(f).querySelector('[data-clear-filters]')).toBeNull();
  });

  it('busca sem resultado: estado proprio com "Limpar filtros", nunca a tela de convidar', () => {
    const phone = render('OWNER', { roster: fullRoster, invites: allInvites });
    search(phone, 'zzzz');
    const empty = host(phone).querySelector('[data-empty-search]');
    expect(empty?.textContent).toContain('Nenhum resultado');
    expect(host(phone).querySelector('app-person-card')).toBeNull();
    expect(host(phone).querySelector('[data-empty]')).toBeNull();
    // The sticky invite bar is still there: no match is not "nobody here".
    expect(host(phone).querySelector('[data-invite-open]')).not.toBeNull();
    empty?.querySelector<HTMLButtonElement>('[data-clear-filters]')?.click();
    phone.detectChanges();
    expect(host(phone).querySelector('[data-empty-search]')).toBeNull();
    expect(order(phone)).toHaveLength(7);

    const desk = render('OWNER', { roster: fullRoster, invites: allInvites, mobile: false });
    search(desk, 'zzzz');
    expect(host(desk).querySelector('table')).toBeNull();
    expect(host(desk).querySelector('[data-empty-search]')).not.toBeNull();
  });

  it('o resumo descreve a empresa inteira: busca e filtros nao mexem nos numeros', () => {
    const f = render('OWNER', { roster: fullRoster, invites: allInvites, mobile: false });
    const before = ['total', 'management', 'drivers', 'pending'].map((k) => kpi(f, k));
    expect(before).toEqual(['4', '2', '2', '2']);
    choose(f, 'status', 'EXPIRED');
    search(f, 'expirada');
    expect(order(f)).toHaveLength(1);
    expect(['total', 'management', 'drivers', 'pending'].map((k) => kpi(f, k))).toEqual(before);
  });

  // -------------------------------------------------- phones: inline filters
  it('celular: busca e os dois selects ficam na tela, empilhados, com contagem de resultados', () => {
    const f = render('OWNER', { roster: fullRoster, invites: allInvites });
    expect(host(f).querySelector('#members-search')?.getAttribute('placeholder')).toBe(
      'Buscar por nome ou e-mail…',
    );
    expect(host(f).querySelector('[data-filter-open]')).toBeNull();
    expect(host(f).querySelector('[data-filter-access]')).not.toBeNull();
    expect(host(f).querySelector('[data-filter-status]')).not.toBeNull();
    expect(count(f)).toBe('7 resultados');
    // 16px fields: below that iOS zooms the page on focus.
    expect(host(f).querySelector('#members-search')?.className).toContain('text-base');
    expect(host(f).querySelector('[data-filter-status]')?.className).toContain('text-base');
  });

  it('celular: os selects filtram na hora e "Limpar filtros" volta tudo, mantendo a busca', () => {
    const f = render('OWNER', { roster: fullRoster, invites: allInvites });
    search(f, 'empresa');
    choose(f, 'access', 'DRIVER');
    expect(order(f)).toEqual([
      'jose@empresa.com.br',
      'caio@empresa.com.br',
      'motorista.novo@empresa.com.br',
    ]);
    host(f).querySelector<HTMLButtonElement>('[data-clear-filters]')?.click();
    f.detectChanges();
    expect(host(f).querySelector('[data-clear-filters]')).toBeNull();
    expect(order(f)).toHaveLength(7);
  });

  it('a linha filtrada continua com as mesmas acoes: o menu abre a folha da pessoa certa', () => {
    const f = render('OWNER', { roster: fullRoster, invites: allInvites });
    search(f, 'caio');
    startRemoval(f, 'Motorista Caio');
    confirmButton(f, 'Remover acesso').click();
    f.detectChanges();
    expect(remove).toHaveBeenCalledWith('user-motorista');
  });

  // ================================================================ INVITE ENTRY
  it('o convite tem UM caminho: o botao, e nenhum link para a rota /configuracoes/convites', () => {
    const f = render('OWNER');
    expect(buttonByText(host(f), 'Convidar pessoa')).toBeDefined();
    const link = Array.from(host(f).querySelectorAll('a')).find(
      (a) => a.getAttribute('href') === '/configuracoes/convites',
    );
    expect(link).toBeUndefined();
  });

  it('o botao principal fica no topo do cartao Lista, no celular e no desktop, sem barra fixa', () => {
    for (const mobile of [true, false]) {
      const f = render('OWNER', { mobile });
      const buttons = host(f).querySelectorAll('[data-invite-open]');
      expect(buttons).toHaveLength(1);
      expect(buttons[0].closest('.fixed')).toBeNull();
    }
  });

  it('a folha de convite abre no clique, foca o painel, fecha no Esc e devolve o foco', () => {
    const f = render('OWNER');
    const opener = host(f).querySelector<HTMLButtonElement>('[data-invite-open]') as HTMLButtonElement;
    opener.focus();
    const s = openInvite(f);
    expect(s.getAttribute('aria-modal')).toBe('true');
    expect(s.querySelector('h2')?.textContent).toContain('Quem você quer convidar?');
    expect(s.contains(document.activeElement)).toBe(true);

    s.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    f.detectChanges();
    expect(sheet(f)).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('DONO e GERENTE veem Gerenciador e Motorista, e nenhum chega com Motorista pre-escolhido', () => {
    const asOwner = render('OWNER');
    const s1 = openInvite(asOwner);
    expect(s1.querySelector('[data-role-option="MANAGER"]')?.textContent).toContain('Gerenciador');
    expect(s1.querySelector('[data-role-option="DRIVER"]')?.textContent).toContain('Motorista');
    expect(s1.querySelector('[data-driver-banner]')).toBeNull();

    const asManager = render('MANAGER', { roster: [owner, { ...manager, userId: ME }] });
    const s2 = openInvite(asManager);
    expect(s2.querySelector('[data-role-option="MANAGER"]')?.textContent).toContain('Gerenciador');
    expect(s2.querySelector('[data-role-option="DRIVER"]')?.textContent).toContain('Motorista');
    expect(s2.querySelector('[data-role-option="DRIVER"]')?.getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(s2.querySelector('[data-driver-banner]')).toBeNull();
  });

  it('GERENTE convida um gerenciador: manda role MANAGER, com o mesmo contrato do dono', () => {
    const f = render('MANAGER', { roster: [owner, { ...manager, userId: ME }] });
    goToManagerForm(f);
    fill(f, 'invite-name', 'Patrícia Souza');
    fill(f, 'invite-email', 'patricia@empresa.com.br');
    fill(f, 'invite-cpf', '52998224725');
    fill(f, 'invite-phone', '11987654321');
    submitManagerForm(f);

    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({
      email: 'patricia@empresa.com.br',
      role: 'MANAGER',
      name: 'Patrícia Souza',
      cpf: '52998224725',
      phone: '11987654321',
    });
    expect(success).toHaveBeenCalledWith('Convite enviado para «patricia@empresa.com.br».');
  });

  it.each(PHONES)('telefone do gerenciador %s mostra %s e convida com %s', (typed, shown, digits) => {
    const f = render('MANAGER', { roster: [owner, { ...manager, userId: ME }] });
    goToManagerForm(f);
    fill(f, 'invite-name', 'Patrícia Souza');
    fill(f, 'invite-email', 'patricia@empresa.com.br');
    fill(f, 'invite-cpf', '52998224725');
    fill(f, 'invite-phone', typed);
    const phone = document.querySelector<HTMLInputElement>('#invite-phone')!;
    expect(acceptsPaste(phone)).toBe(true);
    expect(phone.value).toBe(shown);
    submitManagerForm(f);
    expect(create.mock.calls[0]?.[0].phone).toBe(digits);
  });

  it.each(UNFIT_PHONES)('telefone do gerenciador %s não convida', (typed) => {
    const f = render('MANAGER', { roster: [owner, { ...manager, userId: ME }] });
    goToManagerForm(f);
    fill(f, 'invite-name', 'Patrícia Souza');
    fill(f, 'invite-email', 'patricia@empresa.com.br');
    fill(f, 'invite-cpf', '52998224725');
    fill(f, 'invite-phone', typed);
    submitManagerForm(f);
    expect(create).not.toHaveBeenCalled();
  });

  describe('Motorista: convidar quem ja esta cadastrado', () => {
    const nunca: InvitableDriver = {
      id: 'drv-1',
      name: 'Ana Nunca',
      email: 'ana@empresa.com.br',
      lastInviteId: null,
      lastInviteStatus: null,
    };
    const vencido: InvitableDriver = {
      id: 'drv-2',
      name: 'Bruno Vencido',
      email: 'bruno@empresa.com.br',
      lastInviteId: 'inv-old',
      lastInviteStatus: 'EXPIRED',
    };
    const semEmail: InvitableDriver = {
      id: 'drv-3',
      name: 'Carla Sem Email',
      email: null,
      lastInviteId: null,
      lastInviteStatus: null,
    };

    function chooseDriver(f: ComponentFixture<CompanyMembers>): HTMLElement {
      const s = openInvite(f);
      s.querySelector<HTMLButtonElement>('[data-role-option="DRIVER"]')?.click();
      f.detectChanges();
      return sheet(f) as HTMLElement;
    }

    const rows = (s: HTMLElement): HTMLElement[] =>
      Array.from(s.querySelectorAll<HTMLElement>('[data-invitable-driver]'));

    it('lista os motoristas nunca convidados ou com convite vencido, vindos do servidor', () => {
      const f = render('OWNER', { invitable: [nunca, vencido] });
      const s = chooseDriver(f);

      expect(invitableDrivers).toHaveBeenCalledTimes(1);
      const list = rows(s);
      expect(list.map((r) => r.getAttribute('data-invitable-driver'))).toEqual(['drv-1', 'drv-2']);
      expect(list[0].textContent).toContain('Ana Nunca');
      expect(list[0].textContent).toContain('ana@empresa.com.br');
      expect(list[0].querySelector('[data-invitable-chip]')).toBeNull();
      expect(buttonByText(list[0], 'Convidar')).toBeDefined();
      expect(list[1].querySelector('[data-invitable-chip]')?.textContent).toContain('Convite expirado');
      expect(buttonByText(list[1], 'Reenviar convite')).toBeDefined();
    });

    it('Convidar envia role DRIVER com o e-mail e o nome do cadastro e avisa a pagina', () => {
      const f = render('MANAGER', {
        roster: [owner, { ...manager, userId: ME }],
        invitable: [nunca],
      });
      const s = chooseDriver(f);
      buttonByText(rows(s)[0], 'Convidar')?.click();
      f.detectChanges();

      expect(create).toHaveBeenCalledTimes(1);
      expect(create).toHaveBeenCalledWith({
        email: 'ana@empresa.com.br',
        role: 'DRIVER',
        name: 'Ana Nunca',
      });
      expect(success).toHaveBeenCalledWith('Convite enviado para «ana@empresa.com.br».');
    });

    it('convite vencido e REENVIADO pelo id (sem criar outro) e mostra o link novo', () => {
      const f = render('OWNER', { invitable: [vencido] });
      resendInvite.mockReturnValue(of({ acceptUrl: 'https://mycarshub.app.br/convite/tok_drv' }));
      const s = chooseDriver(f);
      buttonByText(rows(s)[0], 'Reenviar convite')?.click();
      f.detectChanges();

      expect(resendInvite).toHaveBeenCalledTimes(1);
      expect(resendInvite).toHaveBeenCalledWith('inv-old');
      expect(create).not.toHaveBeenCalled();
      expect(success).toHaveBeenCalledWith(
        'Novo convite enviado para bruno@empresa.com.br. O link anterior deixou de valer.',
      );
      expect(host(f).querySelector('[data-invite-sent]')?.textContent).toContain(vencido.email);
      expect(host(f).querySelector<HTMLInputElement>('[data-share-link]')?.value).toBe(
        'https://mycarshub.app.br/convite/tok_drv',
      );
    });

    it('nunca convidado com acceptUrl na criacao mostra o passo "Convite enviado"', () => {
      const f = render('OWNER', { invitable: [nunca] });
      create.mockReturnValue(
        of({
          ...pendingInvite,
          id: 'inv-new',
          email: nunca.email,
          role: 'DRIVER',
          acceptUrl: 'https://mycarshub.app.br/convite/tok_new',
        }),
      );
      const s = chooseDriver(f);
      buttonByText(rows(s)[0], 'Convidar')?.click();
      f.detectChanges();

      expect(resendInvite).not.toHaveBeenCalled();
      expect(host(f).querySelector<HTMLInputElement>('[data-share-link]')?.value).toBe(
        'https://mycarshub.app.br/convite/tok_new',
      );
    });

    it('motorista sem e-mail aparece desabilitado, com o caminho para editar o cadastro', () => {
      const f = render('OWNER', { invitable: [nunca, semEmail] });
      const s = chooseDriver(f);

      const row = rows(s).find((r) => r.getAttribute('data-invitable-driver') === 'drv-3');
      expect(row?.querySelector('[data-invitable-no-email]')?.textContent).toContain(
        'Sem e-mail cadastrado',
      );
      expect(row?.querySelector('button')).toBeNull();
      expect(row?.querySelector('[data-invitable-edit]')?.getAttribute('href')).toBe(
        '/motoristas/drv-3/editar',
      );
      expect(s.querySelector('[data-invitable-hint]')?.textContent).toContain(
        'o cadastro precisa ter e-mail',
      );
    });

    it('falha ao carregar a lista aparece na folha', () => {
      const f = render('OWNER');
      invitableDrivers.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 500, error: {} })),
      );
      const s = chooseDriver(f);

      expect(s.textContent).toContain('Não foi possível carregar os motoristas agora.');
      expect(rows(s)).toHaveLength(0);
    });

    it('enquanto envia, um segundo toque nao dispara outro convite', () => {
      const f = render('OWNER', { invitable: [nunca, { ...nunca, id: 'drv-9', email: 'z@empresa.com.br' }] });
      const pending = new Subject<InviteResponse>();
      create.mockReturnValue(pending.asObservable());
      const s = chooseDriver(f);
      const first = buttonByText(rows(s)[0], 'Convidar') as HTMLButtonElement;
      first.click();
      f.detectChanges();
      first.click();
      buttonByText(rows(s)[1], 'Convidar')?.click();
      f.detectChanges();

      expect(create).toHaveBeenCalledTimes(1);
      expect(rows(s).every((r) => r.querySelector('button')?.disabled)).toBe(true);
    });

    it('recusa do servidor aparece na folha e a lista continua', () => {
      const f = render('OWNER', { invitable: [nunca] });
      create.mockReturnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: { message: 'Já existe um convite pendente para o e-mail: ana@empresa.com.br' },
            }),
        ),
      );
      const s = chooseDriver(f);
      buttonByText(rows(s)[0], 'Convidar')?.click();
      f.detectChanges();

      expect(sheet(f)?.textContent).toContain('Já existe um convite pendente');
      expect(rows(sheet(f) as HTMLElement)).toHaveLength(1);
      expect(success).not.toHaveBeenCalled();
    });

    describe.each([
      ['convite novo', nunca, 'Convidar'],
      ['reenvio', vencido, 'Reenviar convite'],
    ])('%s: a resposta se perde', (_name, driver, label) => {
      function sendAndHold(f: ComponentFixture<CompanyMembers>): (status: number) => void {
        const pending = new Subject<never>();
        create.mockReturnValue(pending);
        resendInvite.mockReturnValue(pending);
        buttonByText(rows(chooseDriver(f))[0], label)?.click();
        f.detectChanges();
        return (status) => {
          pending.error(new HttpErrorResponse({ status, error: null }));
          f.detectChanges();
        };
      }

      it.each([0, 502])('%s: a folha diz que pode ter ido, uma vez so, e a lista e relida', (status) => {
        const f = render('OWNER', { invitable: [driver] });
        sendAndHold(f)(status);
        const words = sheet(f)?.textContent ?? '';
        expect(words).toContain(INVITE_UNKNOWN);
        expect(words).not.toContain('Não foi possível');
        expect(inviteList).toHaveBeenCalledTimes(2);
        // O aviso geral ("Tente novamente") nao fala por cima da folha.
        expect(owned).toEqual([true]);
        expect(toast).not.toHaveBeenCalled();
      });

      it('com a folha fechada, quem diz e o aviso', () => {
        const f = render('OWNER', { invitable: [driver] });
        const fail = sendAndHold(f);
        sheet(f)?.querySelector<HTMLButtonElement>('button[aria-label="Fechar"]')?.click();
        f.detectChanges();
        fail(0);
        expect(toast.mock.calls).toEqual([[INVITE_UNKNOWN]]);
        expect(inviteList).toHaveBeenCalledTimes(2);
      });
    });

    it('sem ninguem para convidar explica e mantem o atalho para o cadastro', async () => {
      const f = render('OWNER', { invitable: [] });
      const s = chooseDriver(f);

      expect(rows(s)).toHaveLength(0);
      expect(s.querySelector('[data-invitable-empty]')?.textContent).toContain(
        'Nenhum motorista para convidar',
      );
      const cta = s.querySelector<HTMLAnchorElement>('[data-driver-create]');
      expect(cta?.getAttribute('href')).toBe('/motoristas/novo');
      cta?.click();
      await f.whenStable();
      expect(TestBed.inject(Router).url).toBe('/motoristas/novo');
      expect(create).not.toHaveBeenCalled();
    });
  });

  it('formulario do gerenciador: obrigatorios bloqueiam o envio, com mensagens nos campos', () => {
    const f = render('OWNER');
    goToManagerForm(f);
    const inputs = Array.from(sheet(f)?.querySelectorAll('input') ?? []);
    expect(inputs.map((i) => i.id)).toEqual([
      'invite-name',
      'invite-email',
      'invite-cpf',
      'invite-phone',
    ]);
    // 16px controls: below that iOS zooms the page on focus.
    inputs.forEach((i) => expect(i.className).toContain('text-base'));
    submitManagerForm(f);
    expect(create).not.toHaveBeenCalled();
    const s = sheet(f)?.textContent ?? '';
    expect(s).toContain('Informe o nome de quem vai gerenciar.');
    expect(s).toContain('Informe o e-mail de quem você quer convidar.');
    expect(s).toContain('Informe o CPF do gerenciador.');
    expect(s).toContain('Informe o telefone do gerenciador.');
    // Neutral helper copy: it must NOT promise an accept without Google.
    expect(s).toContain('Enviaremos um link por e-mail.');
    expect(s).not.toMatch(/Google/);
  });

  it('CPF com digito verificador errado e recusado; a mascara e aplicada', () => {
    const f = render('OWNER');
    goToManagerForm(f);
    fill(f, 'invite-name', 'Patrícia Souza');
    fill(f, 'invite-email', 'patricia@empresa.com.br');
    fill(f, 'invite-cpf', '52998224724');
    fill(f, 'invite-phone', '11987654321');
    expect((host(f).querySelector('#invite-cpf') as HTMLInputElement).value).toBe('529.982.247-24');
    submitManagerForm(f);
    expect(create).not.toHaveBeenCalled();
    expect(sheet(f)?.textContent).toContain('CPF inválido.');
  });

  it('envio do gerenciador manda EXATAMENTE o contrato de hoje e os filtros nao escondem a linha nova', () => {
    const f = render('OWNER');
    goToManagerForm(f);
    fill(f, 'invite-name', '  Patrícia Souza ');
    fill(f, 'invite-email', 'patricia@empresa.com.br ');
    fill(f, 'invite-cpf', '52998224725');
    fill(f, 'invite-phone', '11987654321');
    submitManagerForm(f);

    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({
      email: 'patricia@empresa.com.br',
      role: 'MANAGER',
      name: 'Patrícia Souza',
      cpf: '52998224725',
      phone: '11987654321',
    });
    expect(success).toHaveBeenCalledWith('Convite enviado para «patricia@empresa.com.br».');
    expect(sheet(f)).toBeNull();
    // Re-reads the invites only — sending an invite does not touch the roster.
    expect(inviteList).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('depois de enviar um convite os filtros caem: a linha nova nao fica escondida atras deles', () => {
    const f = render('OWNER', { mobile: false });
    choose(f, 'status', 'ACTIVE');
    search(f, 'caio');
    goToManagerForm(f);
    fill(f, 'invite-name', 'Patrícia Souza');
    fill(f, 'invite-email', 'patricia@empresa.com.br');
    fill(f, 'invite-cpf', '52998224725');
    fill(f, 'invite-phone', '11987654321');
    submitManagerForm(f);
    expect(create).toHaveBeenCalledTimes(1);
    expect(host(f).querySelector<HTMLInputElement>('#members-search')?.value).toBe('');
    expect(host(f).querySelector<HTMLSelectElement>('[data-filter-status]')?.value).toBe('');
  });

  it('erro de convite com copy propria fica DENTRO da folha, com o que foi digitado', () => {
    const f = render('OWNER');
    create.mockReturnValue(throwError(() => error(409)));
    goToManagerForm(f);
    fill(f, 'invite-name', 'Patrícia Souza');
    fill(f, 'invite-email', 'patricia@empresa.com.br');
    fill(f, 'invite-cpf', '52998224725');
    fill(f, 'invite-phone', '11987654321');
    submitManagerForm(f);
    const s = sheet(f);
    expect(s).not.toBeNull();
    expect(s?.querySelector('[role="alert"]')?.textContent).toContain('Atualize a lista');
    expect((host(f).querySelector('#invite-email') as HTMLInputElement).value).toBe(
      'patricia@empresa.com.br',
    );
    expect(success).not.toHaveBeenCalled();
  });

  it('codigo desconhecido cai na mensagem do servidor ou na generica, nunca em erro cru', () => {
    const f = render('OWNER');
    create.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500, error: null })));
    goToManagerForm(f);
    fill(f, 'invite-name', 'Patrícia Souza');
    fill(f, 'invite-email', 'patricia@empresa.com.br');
    fill(f, 'invite-cpf', '52998224725');
    fill(f, 'invite-phone', '11987654321');
    submitManagerForm(f);
    const alert = sheet(f)?.querySelector('[role="alert"]')?.textContent ?? '';
    expect(alert.trim().length).toBeGreaterThan(0);
    expect(alert).not.toContain('500');
  });

  // ================================================================ INVITE LINK (copy / WhatsApp)
  /**
   * The creation answer is the ONLY place a link exists. A list row never has one: the token
   * is not stored, so "Copiar link" on a row has to resend first (new token, e-mail again,
   * old link dead) and use the link that comes back.
   */
  describe('link do convite: copiar e enviar pelo WhatsApp', () => {
    const LINK = 'https://mycarshub.app.br/convite/tok_abc123';
    const CONFIRM_COPY =
      'Vamos gerar um novo link. O link anterior deixa de valer e o convidado recebe o e-mail de novo.';

    let writeText: ReturnType<typeof vi.fn>;
    let openTab: MockInstance<typeof window.open>;

    /** A macrotask: every promise the click started has resolved by the time it returns. */
    const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

    function setBrowser(key: 'clipboard' | 'execCommand', value: unknown): void {
      const target = key === 'clipboard' ? navigator : document;
      Object.defineProperty(target, key, { value, configurable: true, writable: true });
    }

    beforeEach(() => {
      writeText = vi.fn().mockResolvedValue(undefined);
      setBrowser('clipboard', { writeText });
      openTab = vi.spyOn(window, 'open').mockReturnValue({ opener: {} } as unknown as Window);
    });

    afterEach(() => {
      delete (navigator as unknown as Record<string, unknown>)['clipboard'];
      delete (document as unknown as Record<string, unknown>)['execCommand'];
      vi.restoreAllMocks();
    });

    function sendManagerInvite(f: ComponentFixture<CompanyMembers>, acceptUrl?: string | null): void {
      create.mockReturnValue(
        of({
          ...pendingInvite,
          id: 'inv-new',
          email: 'patricia@empresa.com.br',
          role: 'MANAGER',
          ...(acceptUrl === undefined ? {} : { acceptUrl }),
        }),
      );
      goToManagerForm(f);
      fill(f, 'invite-name', 'Patrícia Souza');
      fill(f, 'invite-email', 'patricia@empresa.com.br');
      fill(f, 'invite-cpf', '52998224725');
      fill(f, 'invite-phone', '11987654321');
      submitManagerForm(f);
    }

    const sentArea = (f: ComponentFixture<CompanyMembers>): HTMLElement | null =>
      host(f).querySelector<HTMLElement>('[data-invite-sent]');
    const linkField = (f: ComponentFixture<CompanyMembers>): HTMLInputElement | null =>
      host(f).querySelector<HTMLInputElement>('[data-share-link]');

    function chooseRowAction(
      f: ComponentFixture<CompanyMembers>,
      email: string,
      attr: 'data-copy-invite-link' | 'data-whatsapp-invite-link',
    ): void {
      expect(openRowActions(f, email), `${email} nao tem acoes`).toBe(true);
      sheet(f)?.querySelector<HTMLButtonElement>(`[${attr}]`)?.click();
      f.detectChanges();
    }

    // ------------------------------------------------ right after inviting
    it('com acceptUrl na resposta a folha NAO fecha: confirma o e-mail e oferece o link', () => {
      const f = render('OWNER', { companyName: 'Locadora Sol' });
      sendManagerInvite(f, LINK);

      const area = sentArea(f);
      expect(area).not.toBeNull();
      expect(sheet(f)?.querySelector('h2')?.textContent).toContain('Convite enviado');
      expect(area?.textContent).toContain('Convite enviado para patricia@empresa.com.br.');
      expect(linkField(f)?.value).toBe(LINK);
      // The e-mail confirmation of today is still there, and the list was re-read.
      expect(success).toHaveBeenCalledWith('Convite enviado para «patricia@empresa.com.br».');
      expect(inviteList).toHaveBeenCalledTimes(2);
      expect(area?.querySelector('[data-copy-link]')?.textContent).toContain('Copiar link');
    });

    it('WhatsApp: ancora para wa.me, texto codificado com a empresa e o link, nova aba, noopener', () => {
      const f = render('OWNER', { companyName: 'Locadora Sol' });
      sendManagerInvite(f, LINK);

      const a = sentArea(f)?.querySelector<HTMLAnchorElement>('[data-whatsapp-link]');
      expect(a?.textContent).toContain('Enviar pelo WhatsApp');
      expect(a?.getAttribute('target')).toBe('_blank');
      expect(a?.getAttribute('rel')).toContain('noopener');
      const href = a?.getAttribute('href') ?? '';
      expect(href.startsWith('https://wa.me/?text=')).toBe(true);
      // Encoded, not concatenated: the link has no bare `:`, `/`, `?` after `text=`.
      expect(href.slice('https://wa.me/?text='.length)).not.toContain('://');
      const text = new URL(href).searchParams.get('text') ?? '';
      expect(text).toContain('Locadora Sol');
      expect(text).toContain(LINK);
    });

    it('copiar: grava na area de transferencia, avisa no toast e mostra o estado na folha', async () => {
      const f = render('OWNER');
      sendManagerInvite(f, LINK);

      sentArea(f)?.querySelector<HTMLButtonElement>('[data-copy-link]')?.click();
      await flush();
      f.detectChanges();

      expect(writeText).toHaveBeenCalledWith(LINK);
      expect(success).toHaveBeenCalledWith('Link copiado');
      const area = sentArea(f);
      expect(area?.querySelector('[data-copy-link]')?.textContent).toContain('Link copiado');
      const live = area?.querySelector('[data-share-status]');
      expect(live?.textContent).toContain('Link copiado');
      expect(live?.getAttribute('aria-live')).toBe('polite');
    });

    it('copiar sem Clipboard API (http, navegador antigo): usa o textarea escondido', async () => {
      delete (navigator as unknown as Record<string, unknown>)['clipboard'];
      const execCommand = vi.fn(() => true);
      setBrowser('execCommand', execCommand);
      const f = render('OWNER');
      sendManagerInvite(f, LINK);

      sentArea(f)?.querySelector<HTMLButtonElement>('[data-copy-link]')?.click();
      await flush();
      f.detectChanges();

      expect(execCommand).toHaveBeenCalledWith('copy');
      expect(success).toHaveBeenCalledWith('Link copiado');
      expect(sentArea(f)?.querySelector('[data-copy-link]')?.textContent).toContain('Link copiado');
      expect(document.querySelector('textarea')).toBeNull();
    });

    it('fechar a folha DESCARTA o link: nem no DOM, nem ao reabrir', () => {
      const f = render('OWNER', { companyName: 'Locadora Sol' });
      sendManagerInvite(f, LINK);
      expect(host(f).innerHTML).toContain('tok_abc123');

      sheet(f)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      f.detectChanges();
      expect(sheet(f)).toBeNull();
      expect(host(f).innerHTML).not.toContain('tok_abc123');

      const reopened = openInvite(f);
      expect(sentArea(f)).toBeNull();
      expect(linkField(f)).toBeNull();
      expect(reopened.querySelector('[data-role-option="MANAGER"]')).not.toBeNull();
      expect(host(f).innerHTML).not.toContain('tok_abc123');
    });

    it('Concluir fecha a folha e tambem descarta o link', () => {
      const f = render('OWNER');
      sendManagerInvite(f, LINK);

      sheet(f)?.querySelector<HTMLButtonElement>('[data-invite-done]')?.click();
      f.detectChanges();

      expect(sheet(f)).toBeNull();
      expect(host(f).innerHTML).not.toContain('tok_abc123');
    });

    it('o link nunca vai para o storage', () => {
      const f = render('OWNER');
      sendManagerInvite(f, LINK);

      const stored = JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage });
      expect(stored).not.toContain('tok_abc123');
    });

    it('backend antigo (sem acceptUrl, ou nulo): a folha fecha como sempre e nao ha area de link', () => {
      for (const acceptUrl of [undefined, null, '   ']) {
        const f = render('OWNER');
        sendManagerInvite(f, acceptUrl);

        expect(sheet(f), String(acceptUrl)).toBeNull();
        expect(sentArea(f)).toBeNull();
        expect(success).toHaveBeenCalledWith('Convite enviado para «patricia@empresa.com.br».');
      }
    });

    // ------------------------------------------------ rows already in the list
    it('linha da lista NAO mostra link nenhum antes de reenviar — nem na folha de acoes', () => {
      const f = render('OWNER', { roster: [owner], invites: [pendingInvite, expiredInvite] });

      expect(host(f).querySelector('[data-share-link]')).toBeNull();
      expect(host(f).querySelector('a[href*="wa.me"]')).toBeNull();
      expect(host(f).textContent).not.toMatch(/\/convite\/|https?:\/\//);

      openRowActions(f, 'convidada@');
      expect(linkField(f)).toBeNull();
      expect(sheet(f)?.querySelector('a[href*="wa.me"]')).toBeNull();
      expect(sheet(f)?.querySelector('[data-copy-invite-link]')?.textContent).toContain(
        'Copiar link',
      );
      expect(sheet(f)?.querySelector('[data-whatsapp-invite-link]')?.textContent).toContain(
        'Enviar pelo WhatsApp',
      );
      expect(resendInvite).not.toHaveBeenCalled();
    });

    it('Copiar link: pede confirmacao com a copy honesta e SO reenvia depois do OK', async () => {
      const f = render('OWNER', { roster: [owner], invites: [expiredInvite] });
      resendInvite.mockReturnValue(of({ acceptUrl: LINK }));

      chooseRowAction(f, 'expirada@', 'data-copy-invite-link');

      expect(resendInvite).not.toHaveBeenCalled();
      expect(writeText).not.toHaveBeenCalled();
      expect(confirmDialog(f).textContent).toContain(CONFIRM_COPY);
      // The actions sheet is gone: only the confirmation is on screen.
      expect(sheet(f)).toBeNull();

      confirmButton(f, 'Gerar e copiar').click();
      f.detectChanges();
      await flush();
      f.detectChanges();

      expect(resendInvite).toHaveBeenCalledTimes(1);
      expect(resendInvite).toHaveBeenCalledWith('inv-2');
      expect(writeText).toHaveBeenCalledWith(LINK);
      expect(success).toHaveBeenCalledWith('Link copiado');
      // The new expiry comes from the server: the list is re-read.
      expect(inviteList).toHaveBeenCalledTimes(2);
      expect(host(f).innerHTML).not.toContain('tok_abc123');
      expect(host(f).querySelector('app-confirm-dialog [role="dialog"]')).toBeNull();
    });

    it('cancelar a confirmacao nao reenvia, nao copia e nao mexe no link antigo', async () => {
      const f = render('OWNER', { roster: [owner], invites: [pendingInvite] });
      resendInvite.mockReturnValue(of({ acceptUrl: LINK }));

      chooseRowAction(f, 'convidada@', 'data-copy-invite-link');
      confirmButton(f, 'Cancelar').click();
      f.detectChanges();
      await flush();

      expect(resendInvite).not.toHaveBeenCalled();
      expect(writeText).not.toHaveBeenCalled();
      expect(host(f).querySelector('app-confirm-dialog [role="dialog"]')).toBeNull();
    });

    it('Enviar pelo WhatsApp: confirma, reenvia e abre o wa.me com o link NOVO e a empresa', async () => {
      const f = render('OWNER', {
        roster: [owner],
        invites: [pendingInvite],
        companyName: 'Locadora Sol',
      });
      resendInvite.mockReturnValue(of({ acceptUrl: LINK }));

      chooseRowAction(f, 'convidada@', 'data-whatsapp-invite-link');
      expect(confirmDialog(f).textContent).toContain(CONFIRM_COPY);
      expect(openTab).not.toHaveBeenCalled();

      confirmButton(f, 'Gerar e enviar').click();
      f.detectChanges();
      await flush();
      f.detectChanges();

      expect(resendInvite).toHaveBeenCalledWith('inv-1');
      expect(openTab).toHaveBeenCalledTimes(1);
      const url = openTab.mock.calls[0][0] as string;
      expect(url.startsWith('https://wa.me/?text=')).toBe(true);
      const text = new URL(url).searchParams.get('text') ?? '';
      expect(text).toContain(LINK);
      expect(text).toContain('Locadora Sol');
      expect(openTab.mock.calls[0][1]).toBe('_blank');
      expect(host(f).querySelector('[data-share-link]')).toBeNull();
    });

    it('aba do WhatsApp bloqueada: o link NOVO vai para uma folha, com os botoes a um toque', async () => {
      openTab.mockReturnValue(null);
      const f = render('OWNER', { roster: [owner], invites: [pendingInvite] });
      resendInvite.mockReturnValue(of({ acceptUrl: LINK }));

      chooseRowAction(f, 'convidada@', 'data-whatsapp-invite-link');
      confirmButton(f, 'Gerar e enviar').click();
      f.detectChanges();
      await flush();
      f.detectChanges();

      expect(linkField(f)?.value).toBe(LINK);
      expect(sheet(f)?.querySelector('[data-whatsapp-link]')).not.toBeNull();
      expect(sheet(f)?.querySelector('h2')?.textContent).toContain('Link do convite');
      expect(sheet(f)?.textContent).toContain('O anterior deixou de valer');

      // Closing it drops the link from the page.
      sheet(f)?.querySelector<HTMLButtonElement>('[data-link-done]')?.click();
      f.detectChanges();
      expect(sheet(f)).toBeNull();
      expect(host(f).innerHTML).not.toContain('tok_abc123');
    });

    it('copia recusada pelo navegador: tambem cai na folha em vez de dizer "copiado"', async () => {
      writeText.mockRejectedValue(new DOMException('negado', 'NotAllowedError'));
      const f = render('OWNER', { roster: [owner], invites: [pendingInvite] });
      resendInvite.mockReturnValue(of({ acceptUrl: LINK }));

      chooseRowAction(f, 'convidada@', 'data-copy-invite-link');
      confirmButton(f, 'Gerar e copiar').click();
      f.detectChanges();
      await flush();
      f.detectChanges();

      expect(success).not.toHaveBeenCalledWith('Link copiado');
      expect(linkField(f)?.value).toBe(LINK);
    });

    it('reenvio recusado (limite de reenvios): mostra a frase do servidor e nao copia nada', async () => {
      const f = render('OWNER', { roster: [owner], invites: [pendingInvite] });
      resendInvite.mockReturnValue(
        throwError(() => error(400, 'Limite de 3 reenvios atingido para este convite.')),
      );

      chooseRowAction(f, 'convidada@', 'data-copy-invite-link');
      confirmButton(f, 'Gerar e copiar').click();
      f.detectChanges();
      await flush();
      f.detectChanges();

      expect(text(f)).toContain('Limite de 3 reenvios atingido');
      expect(writeText).not.toHaveBeenCalled();
      expect(openTab).not.toHaveBeenCalled();
      expect(linkField(f)).toBeNull();
      expect(success).not.toHaveBeenCalled();
      // The lock is released: the row is actionable again.
      expect(rowOf(f, 'convidada@').querySelector('[data-invite-actions]')).not.toBeNull();
      expect(rowOf(f, 'convidada@').getAttribute('aria-busy')).toBeNull();
    });

    it('410 no reenvio por Copiar link usa a mesma frase de sempre', async () => {
      const f = render('OWNER', { roster: [owner], invites: [pendingInvite] });
      resendInvite.mockReturnValue(throwError(() => error(410)));

      chooseRowAction(f, 'convidada@', 'data-copy-invite-link');
      confirmButton(f, 'Gerar e copiar').click();
      f.detectChanges();
      await flush();
      f.detectChanges();

      expect(text(f)).toContain('expirou');
      expect(writeText).not.toHaveBeenCalled();
    });

    it('backend antigo (reenvio sem link): cai no aviso de reenvio, sem copiar nem abrir nada', async () => {
      for (const body of [undefined, {}, { acceptUrl: null }]) {
        const f = render('OWNER', { roster: [owner], invites: [pendingInvite] });
        resendInvite.mockReturnValue(of(body));

        chooseRowAction(f, 'convidada@', 'data-copy-invite-link');
        confirmButton(f, 'Gerar e copiar').click();
        f.detectChanges();
        await flush();
        f.detectChanges();

        expect(success).toHaveBeenCalledWith(
          expect.stringContaining('link anterior deixou de valer'),
        );
        expect(writeText).not.toHaveBeenCalled();
        expect(openTab).not.toHaveBeenCalled();
        expect(linkField(f)).toBeNull();
      }
    });

    it('desktop: com outra acao em andamento, Copiar link e WhatsApp ficam desabilitados', () => {
      const f = render('OWNER', {
        roster: [owner],
        invites: [pendingInvite, driverInvite],
        mobile: false,
      });
      resendInvite.mockReturnValue(NEVER);
      const open = (email: string): HTMLElement => {
        const row = rowOf(f, email);
        row
          .querySelector<HTMLButtonElement>('app-actions-menu button[aria-haspopup="menu"]')
          ?.click();
        f.detectChanges();
        return row;
      };

      const first = open('convidada@');
      first.querySelector<HTMLButtonElement>('[role="menuitem"]')?.click();
      f.detectChanges();
      expect(resendInvite).toHaveBeenCalledTimes(1);

      const second = open('motorista.novo@');
      expect(second.querySelector<HTMLButtonElement>('[data-copy-invite-link]')?.disabled).toBe(true);
      expect(second.querySelector<HTMLButtonElement>('[data-whatsapp-invite-link]')?.disabled).toBe(
        true,
      );
    });

    it('desktop: Copiar link e WhatsApp no menu da linha seguem o mesmo caminho confirmado', async () => {
      const f = render('OWNER', {
        roster: [owner],
        invites: [pendingInvite],
        mobile: false,
        companyName: 'Locadora Sol',
      });
      resendInvite.mockReturnValue(of({ acceptUrl: LINK }));
      const row = rowOf(f, 'convidada@');
      row.querySelector<HTMLButtonElement>('app-actions-menu button[aria-haspopup="menu"]')?.click();
      f.detectChanges();
      row.querySelector<HTMLButtonElement>('[data-copy-invite-link]')?.click();
      f.detectChanges();

      expect(resendInvite).not.toHaveBeenCalled();
      expect(confirmDialog(f).textContent).toContain(CONFIRM_COPY);
      confirmButton(f, 'Gerar e copiar').click();
      f.detectChanges();
      await flush();

      expect(resendInvite).toHaveBeenCalledWith('inv-1');
      expect(writeText).toHaveBeenCalledWith(LINK);
    });
  });

  it('voltar do formulario retorna a escolha do nivel', () => {
    const f = render('OWNER');
    goToManagerForm(f);
    sheet(f)?.querySelector<HTMLButtonElement>('button[aria-label="Voltar"]')?.click();
    f.detectChanges();
    expect(sheet(f)?.querySelector('[data-role-option="MANAGER"]')).not.toBeNull();
  });

  describe('o formulario do gerenciador atravessa os passos', () => {
    const LINK = 'https://exemplo.test/convite/abc';
    const back = (f: ComponentFixture<CompanyMembers>): HTMLButtonElement | null | undefined =>
      sheet(f)?.querySelector<HTMLButtonElement>('button[aria-label="Voltar"]');
    const typed = (f: ComponentFixture<CompanyMembers>): string[] =>
      ['name', 'email', 'cpf', 'phone'].map(
        (id) => host(f).querySelector<HTMLInputElement>('#invite-' + id)?.value ?? '',
      );
    const WRITTEN = [
      'Patrícia Exemplo',
      'patricia@exemplo.test',
      '529.982.247-25',
      '(11) 98765-4321',
    ];

    function fillManager(f: ComponentFixture<CompanyMembers>): void {
      goToManagerForm(f);
      fill(f, 'invite-name', 'Patrícia Exemplo');
      fill(f, 'invite-email', 'patricia@exemplo.test');
      fill(f, 'invite-cpf', '52998224725');
      fill(f, 'invite-phone', '11987654321');
    }

    const close = (f: ComponentFixture<CompanyMembers>): void => {
      sheet(f)?.querySelector<HTMLButtonElement>('button[aria-label="Fechar"]')?.click();
      f.detectChanges();
    };

    /** Envia e segura a resposta. */
    function sendAndHold(f: ComponentFixture<CompanyMembers>): {
      answer(): void;
      fail(err: HttpErrorResponse): void;
    } {
      const pending = new Subject<InviteResponse & { acceptUrl: string }>();
      create.mockReturnValue(pending.asObservable());
      fillManager(f);
      submitManagerForm(f);
      return {
        fail: (err) => {
          pending.error(err);
          f.detectChanges();
        },
        answer: () => {
          pending.next({
            ...pendingInvite,
            id: 'inv-new',
            email: 'patricia@exemplo.test',
            role: 'MANAGER',
            acceptUrl: LINK,
          });
          f.detectChanges();
        },
      };
    }

    it('Voltar e avancar de novo mantem o que foi digitado', () => {
      const f = render('OWNER');
      fillManager(f);
      back(f)?.click();
      f.detectChanges();
      sheet(f)?.querySelector<HTMLButtonElement>('[data-role-option="MANAGER"]')?.click();
      f.detectChanges();
      expect(typed(f)).toEqual(WRITTEN);
    });

    it('fechar e abrir de novo mantem o que foi digitado', () => {
      const f = render('OWNER');
      fillManager(f);
      sheet(f)?.querySelector<HTMLButtonElement>('button[aria-label="Fechar"]')?.click();
      f.detectChanges();
      expect(sheet(f)).toBeNull();
      goToManagerForm(f);
      expect(typed(f)).toEqual(WRITTEN);
    });

    it('Voltar espera enquanto envia, e o convite enviado mostra o link e atualiza a lista', () => {
      const f = render('OWNER');
      const { answer } = sendAndHold(f);
      expect(back(f)?.disabled).toBe(true);
      back(f)?.click();
      f.detectChanges();
      expect(sheet(f)?.querySelector('#invite-manager-form')).not.toBeNull();

      answer();
      expect(host(f).querySelector('[data-invite-sent]')).not.toBeNull();
      expect(host(f).querySelector<HTMLInputElement>('[data-share-link]')?.value).toBe(LINK);
      expect(success).toHaveBeenCalledWith('Convite enviado para «patricia@exemplo.test».');
      expect(inviteList).toHaveBeenCalledTimes(2);
    });

    it('fechar enquanto envia: o convite enviado ainda avisa e atualiza a lista', () => {
      const f = render('OWNER');
      const { answer } = sendAndHold(f);
      sheet(f)?.querySelector<HTMLButtonElement>('button[aria-label="Fechar"]')?.click();
      f.detectChanges();
      answer();
      expect(success).toHaveBeenCalledWith('Convite enviado para «Patrícia Exemplo».');
      expect(inviteList).toHaveBeenCalledTimes(2);
    });

    it('sair da pagina enquanto envia: a resposta nao quebra nada', async () => {
      const broke = vi.fn();
      config.onUnhandledError = broke;
      const f = render('OWNER');
      const { answer } = sendAndHold(f);
      f.destroy();
      answer();
      await new Promise((resolve) => setTimeout(resolve, 0));
      config.onUnhandledError = null;
      expect(broke).not.toHaveBeenCalled();
    });

    it('o convite do proprietario tambem segura o Voltar enquanto envia', () => {
      const f = render('OWNER', { query: { convidar: 'proprietario', proprietario: OW1 } });
      const pending = new Subject<InviteResponse>();
      ownerInvite.mockReturnValue(pending.asObservable());
      expect(back(f)?.disabled).toBe(false);
      sheet(f)
        ?.querySelector('[data-owner-invite-email-form]')
        ?.dispatchEvent(new Event('submit'));
      f.detectChanges();
      expect(ownerInvite).toHaveBeenCalledTimes(1);
      expect(back(f)?.disabled).toBe(true);
    });

    it('dois envios seguidos, antes de a tela mudar, criam um convite so', () => {
      const f = render('OWNER');
      create.mockReturnValue(NEVER);
      fillManager(f);
      const form = host(f).querySelector<HTMLFormElement>('#invite-manager-form');
      form?.dispatchEvent(new Event('submit'));
      form?.dispatchEvent(new Event('submit'));
      expect(create).toHaveBeenCalledTimes(1);
    });

    it.each([0, 502])(
      'resposta perdida (%s): nao afirma que o convite nao saiu, e a lista e lida de novo',
      (status) => {
        const f = render('OWNER');
        create.mockReturnValue(throwError(() => new HttpErrorResponse({ status, error: null })));
        fillManager(f);
        submitManagerForm(f);
        const alert = sheet(f)?.querySelector('[role="alert"]')?.textContent ?? '';
        expect(alert).toContain('O convite pode ter sido enviado.');
        expect(alert).not.toContain('Não foi possível');
        expect(typed(f)).toEqual(WRITTEN);
        expect(inviteList).toHaveBeenCalledTimes(2);
        expect(success).not.toHaveBeenCalled();
        expect(toast).not.toHaveBeenCalled();
      },
    );

    describe.each(['a folha fechada', 'a pagina deixada'])('falha com %s', (where) => {
      const leave = (f: ComponentFixture<CompanyMembers>): void =>
        where === 'a folha fechada' ? close(f) : f.destroy();

      it.each([0, 503])('%s: o aviso diz que o convite pode ter ido, e a lista e relida', (status) => {
        const f = render('OWNER');
        const { fail } = sendAndHold(f);
        leave(f);
        fail(new HttpErrorResponse({ status, error: null }));
        expect(toast.mock.calls).toEqual([[INVITE_UNKNOWN]]);
        expect(inviteList).toHaveBeenCalledTimes(2);
      });

      it.each([403, 409, 400])('%s: o aviso traz as palavras do servidor', (status) => {
        const f = render('OWNER');
        const { fail } = sendAndHold(f);
        leave(f);
        fail(error(status, 'O servidor disse o motivo.'));
        expect(toast.mock.calls).toEqual([['O servidor disse o motivo.']]);
        expect(inviteList).toHaveBeenCalledTimes(1);
      });

      it('sessao vencida, ou outra empresa: nao diz nada', () => {
        const expired = render('OWNER');
        const first = sendAndHold(expired);
        leave(expired);
        first.fail(error(401));
        expect(toast).not.toHaveBeenCalled();

        const f = render('OWNER');
        const { fail } = sendAndHold(f);
        leave(f);
        companyId = 'c2';
        fail(error(0));
        expect(toast).not.toHaveBeenCalled();
        expect(inviteList).toHaveBeenCalledTimes(1);
      });
    });

    it('a falha ja dita no aviso nao se repete na folha aberta de novo, e o digitado fica', () => {
      const f = render('OWNER');
      const { fail } = sendAndHold(f);
      close(f);
      fail(error(503));
      goToManagerForm(f);
      expect(sheet(f)?.querySelector('[role="alert"]')).toBeNull();
      expect(typed(f)).toEqual(WRITTEN);
    });

    it('abrir de novo tira a recusa antiga e deixa o que foi digitado', () => {
      const f = render('OWNER');
      const { fail } = sendAndHold(f);
      fail(error(403));
      expect(sheet(f)?.querySelector('[role="alert"]')).not.toBeNull();
      expect(toast).not.toHaveBeenCalled();
      close(f);
      goToManagerForm(f);
      expect(sheet(f)?.querySelector('[role="alert"]')).toBeNull();
      expect(typed(f)).toEqual(WRITTEN);
    });
  });

  describe('o envio ao proprietario dura mais que o formulario', () => {
    type Page = ComponentFixture<CompanyMembers>;
    const close = (f: Page): void => {
      sheet(f)?.querySelector<HTMLButtonElement>('button[aria-label="Fechar"]')?.click();
      f.detectChanges();
    };
    const goToOwner = (f: Page): void => {
      openInvite(f).querySelector<HTMLButtonElement>('[data-role-option="VEHICLE_OWNER"]')?.click();
      f.detectChanges();
      sheet(f)?.querySelector<HTMLButtonElement>(`[data-owner-id="${OW1}"]`)?.click();
      f.detectChanges();
    };
    const alerts = (f: Page): string =>
      [...host(f).querySelectorAll('[role="alert"]')].map((a) => a.textContent?.trim()).join();

    /** Envia e segura a resposta. */
    function sendAndHold(f: Page) {
      const pending = new Subject<InviteResponse>();
      ownerInvite.mockReturnValue(pending.asObservable());
      goToOwner(f);
      sheet(f)
        ?.querySelector('[data-owner-invite-email-form]')
        ?.dispatchEvent(new Event('submit'));
      f.detectChanges();
      expect(ownerInvite).toHaveBeenCalled();
      return {
        fail: (err: HttpErrorResponse) => {
          pending.error(err);
          f.detectChanges();
        },
        answer: () => {
          pending.next(ownerInvitePending);
          f.detectChanges();
        },
      };
    }

    const LEAVE: Record<string, (f: Page) => void> = {
      'a folha fechada': close,
      'a folha fechada e reaberta': (f) => {
        close(f);
        openInvite(f);
      },
      'a pagina deixada': (f) => f.destroy(),
    };

    describe.each(Object.keys(LEAVE))('com %s', (where) => {
      it.each([
        [0, INVITE_UNKNOWN, 2],
        [503, INVITE_UNKNOWN, 2],
        [403, 'O servidor disse o motivo.', 1],
      ])('%s: um aviso so', (status, words, reads) => {
        const f = render('OWNER');
        const { fail } = sendAndHold(f);
        LEAVE[where](f);
        fail(error(status, 'O servidor disse o motivo.'));
        const who = where === 'a folha fechada e reaberta' ? 'Convite para Antônio Ribeiro: ' : '';
        expect(toast.mock.calls).toEqual([[who + words]]);
        expect(inviteList).toHaveBeenCalledTimes(reads);
        expect(alerts(f)).toBe('');
      });

      it('sessao vencida, ou outra empresa: nao diz nada', () => {
        const expired = render('OWNER');
        const first = sendAndHold(expired);
        LEAVE[where](expired);
        first.fail(error(401));
        expect(toast).not.toHaveBeenCalled();

        const f = render('OWNER');
        const { fail } = sendAndHold(f);
        LEAVE[where](f);
        companyId = 'c2';
        fail(error(0));
        expect(toast).not.toHaveBeenCalled();
        expect(inviteList).toHaveBeenCalledTimes(1);
      });
    });

    it.each([
      [0, 'Não recebemos a resposta'],
      [403, 'permissão'],
    ])('%s com a folha aberta: so o formulario diz', (status, words) => {
      const f = render('OWNER');
      const { fail } = sendAndHold(f);
      fail(error(status, 'x'));
      expect(alerts(f)).toContain(words);
      expect(toast).not.toHaveBeenCalled();
    });

    it('reaberta no mesmo proprietario: so o aviso diz', () => {
      const f = render('OWNER');
      const { fail } = sendAndHold(f);
      close(f);
      goToOwner(f);
      fail(error(503));
      expect(alerts(f)).toBe('');
      expect(toast).toHaveBeenCalledTimes(1);
    });

    it('abrir de novo tira a recusa', () => {
      const f = render('OWNER');
      const { fail } = sendAndHold(f);
      fail(error(503));
      expect(alerts(f)).toContain(INVITE_UNKNOWN);
      close(f);
      goToOwner(f);
      expect(alerts(f)).toBe('');
    });

    it.each(['a folha fechada', 'a folha fechada e reaberta'])(
      'com %s, o convite enviado avisa e atualiza a lista',
      (where) => {
        const f = render('OWNER');
        const { answer } = sendAndHold(f);
        LEAVE[where](f);
        answer();
        expect(success).toHaveBeenCalledTimes(1);
        expect(inviteList).toHaveBeenCalledTimes(2);
      },
    );

    it('enviado depois de sair da pagina: um aviso; depois de trocar de empresa: nada', () => {
      const left = render('OWNER');
      const first = sendAndHold(left);
      left.destroy();
      first.answer();
      expect(success.mock.calls).toEqual([['Convite enviado para «Antônio Ribeiro».']]);

      const f = render('OWNER');
      const { answer } = sendAndHold(f);
      companyId = 'c2';
      answer();
      expect(success).not.toHaveBeenCalled();
      expect(inviteList).toHaveBeenCalledTimes(1);
    });

    it('sessao de suporte: a recusa que o aviso de suporte ja disse nao se repete', () => {
      const f = render('OWNER');
      const { fail } = sendAndHold(f);
      close(f);
      fail(error(403, 'Sessão somente leitura', 'IMPERSONATION_READ_ONLY'));
      expect(toast).not.toHaveBeenCalled();
    });
  });

  describe('Proprietário no diálogo "Quem você quer convidar?"', () => {
    it.each(['OWNER', 'MANAGER'])(
      '%s vê três opções: Gerenciador, Motorista e Proprietário',
      (role) => {
        const f = render(role);
        const s = openInvite(f);
        const options = Array.from(s.querySelectorAll('[data-role-option]')).map((o) =>
          o.getAttribute('data-role-option'),
        );
        expect(options).toEqual(['MANAGER', 'DRIVER', 'VEHICLE_OWNER']);
        const ownerOption = s.querySelector('[data-role-option="VEHICLE_OWNER"]');
        expect(ownerOption?.textContent).toContain('Proprietário');
        expect(ownerOption?.textContent).toContain('Acompanha os carros dele, repasses e multas.');
      },
    );

    it('Membros não tem outra entrada de proprietário: o diálogo é o único caminho', () => {
      const f = render('OWNER');
      expect(host(f).querySelector('[data-owner-invite-shortcut]')).toBeNull();
    });

    it('escolher Proprietário lista os proprietários, e tocar um pede o e-mail AQUI, sem sair', () => {
      const f = render('OWNER');
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const s = openInvite(f);
      s.querySelector<HTMLButtonElement>('[data-role-option="VEHICLE_OWNER"]')?.click();
      f.detectChanges();
      expect(sheet(f)?.querySelector('h2')?.textContent).toContain('Convidar proprietário');
      expect(sheet(f)?.querySelector('[data-owner-picker]')).not.toBeNull();
      expect(sheet(f)?.querySelector('[data-owner-picker-state]')?.textContent?.trim()).toBe(
        'Sem acesso',
      );

      sheet(f)?.querySelector<HTMLButtonElement>(`[data-owner-id="${OW1}"]`)?.click();
      f.detectChanges();
      expect(navigate).not.toHaveBeenCalled();
      expect(sheet(f)?.querySelector('[data-owner-invite-who]')?.textContent).toContain(
        'Antônio Ribeiro',
      );
      const email = sheet(f)?.querySelector<HTMLInputElement>('[data-owner-invite-email]');
      expect(email?.value).toBe('antonio@empresa.com.br');
    });

    it('enviar o convite do proprietário chama o endpoint dele, avisa e rele a lista', () => {
      const f = render('OWNER');
      openInvite(f).querySelector<HTMLButtonElement>('[data-role-option="VEHICLE_OWNER"]')?.click();
      f.detectChanges();
      sheet(f)?.querySelector<HTMLButtonElement>(`[data-owner-id="${OW1}"]`)?.click();
      f.detectChanges();
      const email = sheet(f)?.querySelector<HTMLInputElement>('[data-owner-invite-email]');
      if (!email) throw new Error('o e-mail do proprietario nao esta na folha');
      email.value = '  outro@empresa.com.br ';
      email.dispatchEvent(new Event('input'));
      sheet(f)
        ?.querySelector('[data-owner-invite-email-form]')
        ?.dispatchEvent(new Event('submit'));
      f.detectChanges();
      expect(ownerInvite).toHaveBeenCalledWith(OW1, 'outro@empresa.com.br', expect.anything());
      expect(success).toHaveBeenCalledWith(expect.stringContaining('outro@empresa.com.br'));
      expect(inviteList).toHaveBeenCalledTimes(2);
      // No link in the answer: the e-mail was the only channel, so the sheet closes.
      expect(sheet(f)).toBeNull();
    });

    it('e-mail vazio nao envia e diz o que falta', () => {
      const f = render('OWNER');
      openInvite(f).querySelector<HTMLButtonElement>('[data-role-option="VEHICLE_OWNER"]')?.click();
      f.detectChanges();
      sheet(f)?.querySelector<HTMLButtonElement>(`[data-owner-id="${OW1}"]`)?.click();
      f.detectChanges();
      const email = sheet(f)?.querySelector<HTMLInputElement>('[data-owner-invite-email]');
      if (!email) throw new Error('o e-mail do proprietario nao esta na folha');
      email.value = '';
      email.dispatchEvent(new Event('input'));
      sheet(f)
        ?.querySelector('[data-owner-invite-email-form]')
        ?.dispatchEvent(new Event('submit'));
      f.detectChanges();
      expect(ownerInvite).not.toHaveBeenCalled();
      expect(sheet(f)?.textContent).toContain('Informe o e-mail do proprietário.');
    });

    it('Voltar do e-mail volta a lista de proprietarios', () => {
      const f = render('OWNER');
      openInvite(f).querySelector<HTMLButtonElement>('[data-role-option="VEHICLE_OWNER"]')?.click();
      f.detectChanges();
      sheet(f)?.querySelector<HTMLButtonElement>(`[data-owner-id="${OW1}"]`)?.click();
      f.detectChanges();
      sheet(f)?.querySelector<HTMLButtonElement>('button[aria-label="Voltar"]')?.click();
      f.detectChanges();
      expect(sheet(f)?.querySelector('[data-owner-picker]')).not.toBeNull();
    });

    it('link do detalhe do proprietario abre a folha ja no e-mail dele e limpa a URL', () => {
      const f = render('OWNER', { query: { convidar: 'proprietario', proprietario: OW1 } });
      expect(sheet(f)?.querySelector('[data-owner-invite-email]')).not.toBeNull();
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({
          queryParams: { convidar: null, proprietario: null },
          replaceUrl: true,
        }),
      );
    });

    it('link antigo de Convites (?convidar=pessoa) abre a escolha do nivel de acesso', () => {
      const f = render('OWNER', { query: { convidar: 'pessoa' } });
      expect(sheet(f)?.querySelectorAll('[data-role-option]')).toHaveLength(3);
    });

    it('o convite pendente do proprietario aparece na lista com o nome dele e "Convite enviado"', () => {
      const f = render('OWNER', { roster: [owner], invites: [ownerInvitePending] });
      const row = rowOf(f, 'Antônio Ribeiro');
      expect(row.textContent).toContain('Proprietário');
      expect(row.querySelector('[data-status-chip]')?.textContent?.trim()).toBe('Convite enviado');
    });

    function resendRow(f: ComponentFixture<CompanyMembers>, title: string): void {
      openRowActions(f, title);
      sheet(f)?.querySelector<HTMLButtonElement>('[data-resend-invite]')?.click();
      f.detectChanges();
    }

    it('reenviar o convite do proprietario e UM POST no endpoint dele, sem cancelar antes', () => {
      const f = render('OWNER', { roster: [owner], invites: [ownerInvitePending] });
      openRowActions(f, 'Antônio Ribeiro');
      expect(sheet(f)?.querySelector('[data-open-owner]')).not.toBeNull();
      sheet(f)?.querySelector<HTMLButtonElement>('[data-resend-invite]')?.click();
      f.detectChanges();
      expect(cancelInvite).not.toHaveBeenCalled();
      expect(ownerInvite).toHaveBeenCalledTimes(1);
      expect(ownerInvite).toHaveBeenCalledWith(OW1, 'antonio@empresa.com.br');
      expect(resendInvite).not.toHaveBeenCalled();
      expect(ownerRevoke).not.toHaveBeenCalled();
    });

    it('usa o vehicleOwnerId do convite, mesmo quando o e-mail bate com outro proprietario', () => {
      const marta = { ...ownerAntonio, id: OW2, fullName: 'Marta Souza' };
      const invite = {
        ...ownerInvitePending,
        vehicleOwnerId: OW2,
        vehicleOwnerName: 'Marta Souza',
      };
      const f = render('OWNER', {
        roster: [owner],
        invites: [invite],
        owners: [ownerAntonio, marta],
      });
      resendRow(f, 'Marta Souza');
      expect(cancelInvite).not.toHaveBeenCalled();
      expect(ownerInvite).toHaveBeenCalledWith(OW2, 'antonio@empresa.com.br');
      expect(ownerRevoke).not.toHaveBeenCalled();
    });

    describe('reenvio do proprietario recusado: o convite antigo segue valendo', () => {
      function failResend(err: HttpErrorResponse): ComponentFixture<CompanyMembers> {
        const f = render('OWNER', { roster: [owner], invites: [ownerInvitePending] });
        ownerInvite.mockReturnValueOnce(throwError(() => err));
        resendRow(f, 'Antônio Ribeiro');
        return f;
      }
      const banner = (f: ComponentFixture<CompanyMembers>): string =>
        host(f).querySelector('app-alert-banner')?.textContent ?? '';

      it('a linha continua na lista e nada foi cancelado', () => {
        const f = failResend(error(500));
        expect(rowOf(f, 'Antônio Ribeiro')).toBeTruthy();
        expect(cancelInvite).not.toHaveBeenCalled();
        expect(ownerRevoke).not.toHaveBeenCalled();
      });

      it('429: pede para esperar alguns minutos', () => {
        const f = failResend(error(429));
        expect(banner(f)).toContain('Muitos envios, tente em alguns minutos.');
        expect(host(f).querySelector('[data-retry-resend]')).toBeNull();
        expect(rowOf(f, 'Antônio Ribeiro')).toBeTruthy();
      });

      it('409 de acesso ativo: diz que o proprietario ja tem acesso', () => {
        const f = failResend(error(409, 'x', 'OWNER_ACCESS_ALREADY_ACTIVE'));
        expect(banner(f)).toContain('Este proprietário já tem acesso.');
        expect(banner(f)).not.toContain('já foi utilizado');
      });

      it('409 de membro: diz que o e-mail ja e da equipe', () => {
        const f = failResend(error(409, 'x', 'INVITE_ALREADY_MEMBER'));
        expect(banner(f)).toContain('Este e-mail já é membro da equipe.');
        expect(banner(f)).not.toContain('já foi utilizado');
      });

      it('409 de limite: diz que a empresa chegou ao limite de pendentes', () => {
        const f = failResend(error(409, 'x', 'INVITE_PENDING_LIMIT_REACHED'));
        expect(banner(f)).toContain('limite de convites pendentes');
      });

      it('5xx: erro generico com "Tentar de novo", que reenvia a mesma linha', () => {
        const f = failResend(error(503));
        expect(banner(f)).toContain('Não foi possível reenviar o convite agora.');
        const retry = host(f).querySelector<HTMLButtonElement>('[data-retry-resend]');
        expect(retry?.textContent).toContain('Tentar de novo');
        retry?.click();
        f.detectChanges();
        expect(ownerInvite).toHaveBeenCalledTimes(2);
        expect(ownerInvite).toHaveBeenLastCalledWith(OW1, 'antonio@empresa.com.br');
        expect(host(f).querySelector('[data-retry-resend]')).toBeNull();
      });
    });

    it('e-mail de dois proprietarios: linha pelo e-mail, sem link do dono, reenvio por id', () => {
      const twin = {
        ...ownerAntonio,
        id: OW2,
        fullName: 'Antônio Filho',
        email: 'ANTONIO@empresa.com.br ',
      };
      const f = render('OWNER', {
        roster: [owner],
        invites: [ownerInvitePending],
        owners: [ownerAntonio, twin],
      });
      expect(rowOf(f, 'antonio@empresa.com.br').textContent).not.toContain('Antônio');
      openRowActions(f, 'antonio@empresa.com.br');
      expect(sheet(f)?.querySelector('[data-open-owner]')).toBeNull();
      expect(sheet(f)?.querySelector('[data-cancel-invite]')).not.toBeNull();
      sheet(f)?.querySelector<HTMLButtonElement>('[data-resend-invite]')?.click();
      f.detectChanges();
      expect(resendInvite).toHaveBeenCalledWith('inv-owner');
      expect(ownerInvite).not.toHaveBeenCalled();
      expect(cancelInvite).not.toHaveBeenCalled();
      expect(ownerRevoke).not.toHaveBeenCalled();
    });

    it('proprietario sem cadastro com aquele e-mail: reenvia por id, nunca tira acesso', () => {
      const other = { ...ownerAntonio, email: 'outro@empresa.com.br' };
      const f = render('OWNER', {
        roster: [owner],
        invites: [ownerInvitePending],
        owners: [other],
      });
      openRowActions(f, 'antonio@empresa.com.br');
      expect(sheet(f)?.querySelector('[data-open-owner]')).toBeNull();
      sheet(f)?.querySelector<HTMLButtonElement>('[data-resend-invite]')?.click();
      f.detectChanges();
      expect(resendInvite).toHaveBeenCalledWith('inv-owner');
      expect(ownerInvite).not.toHaveBeenCalled();
      expect(ownerRevoke).not.toHaveBeenCalled();
    });

    it('?proprietario= que nao e UUID nao vira id: a folha abre na escolha do proprietario', () => {
      const f = render('OWNER', { query: { convidar: 'proprietario', proprietario: '../x' } });
      expect(sheet(f)?.querySelector('[data-owner-invite-email]')).toBeNull();
      expect(sheet(f)?.querySelector('[data-owner-picker]')).not.toBeNull();
    });

    it('cancelar o convite do proprietario cancela pelo id, como qualquer convite', () => {
      const f = render('OWNER', { roster: [owner], invites: [ownerInvitePending] });
      openRowActions(f, 'Antônio Ribeiro');
      sheet(f)?.querySelector<HTMLButtonElement>('[data-cancel-invite]')?.click();
      f.detectChanges();
      confirmButton(f, 'Cancelar convite').click();
      f.detectChanges();
      expect(cancelInvite).toHaveBeenCalledWith('inv-owner');
    });

    it('Voltar sai da lista de proprietários e volta às três opções', () => {
      const f = render('MANAGER', { roster: [owner, { ...manager, userId: ME }] });
      openInvite(f).querySelector<HTMLButtonElement>('[data-role-option="VEHICLE_OWNER"]')?.click();
      f.detectChanges();
      sheet(f)?.querySelector<HTMLButtonElement>('button[aria-label="Voltar"]')?.click();
      f.detectChanges();
      expect(sheet(f)?.querySelectorAll('[data-role-option]')).toHaveLength(3);
    });
  });
});
