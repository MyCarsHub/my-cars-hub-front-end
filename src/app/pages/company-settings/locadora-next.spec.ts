import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { ListKpiCards } from '../../components/lists/list-kpis/list-kpis';
import { FineLookupSettingsService } from '../../services/fine-lookup-settings.service';
import { renderNext } from '../../services/ui-next.testing';
import { ProfileNext } from '../profile/profile-next';
import { CompanyHubNext } from './company-hub-next';
import { historyKpis } from './history/history-view';
import { MembersKpis } from './members/members-kpis';
import { MembersToolbarNext } from './members/members-toolbar-next';

const hrefs = (el: HTMLElement) => [...el.querySelectorAll('a')].map((a) => a.getAttribute('href'));

const HUB = {
  owner: { name: 'Marina', email: 'owner@exemplo.test', joinedAt: '24/02/2026' },
  name: 'Locadora Exemplo',
  canEdit: true,
  asaasKeyParams: {},
};

const FINES = '/configuracoes/integracoes/buscador-de-multas';
const hubProviders = (lookupEnabled = true) => [
  provideRouter([]),
  { provide: FineLookupSettingsService, useValue: { get: () => of({ lookupEnabled }) } },
];

describe('Empresa, visual novo', () => {
  it('o dono tem editar, contato, linha do dono e todos os atalhos', () => {
    const el: HTMLElement = renderNext(CompanyHubNext, { ...HUB, isOwner: true }, hubProviders())
      .nativeElement;
    expect(el.querySelector('[data-edit-toggle]')).not.toBeNull();
    expect(el.querySelector('[data-owner-row]')?.textContent).toContain('owner@exemplo.test');
    expect(hrefs(el)).toEqual(
      expect.arrayContaining([
        '/configuracoes/contato',
        '/configuracoes/inventario',
        '/configuracoes/integracoes/asaas',
        '/configuracoes/membros',
      ]),
    );
  });

  it('o gerente não vê os dados do dono', () => {
    const el: HTMLElement = renderNext(CompanyHubNext, { ...HUB, isOwner: false }, hubProviders())
      .nativeElement;
    expect(el.querySelector('[data-edit-toggle], [data-contact-link], [data-owner-row]')).toBeNull();
    expect(hrefs(el)).toContain('/configuracoes/inventario');
  });
});

describe('Empresa, o que some', () => {
  const render = (inputs: Record<string, unknown>, lookupEnabled = true): HTMLElement =>
    renderNext(CompanyHubNext, { ...HUB, isOwner: true, ...inputs }, hubProviders(lookupEnabled))
      .nativeElement;

  it('o atalho do Buscador de multas some com a busca desligada', () => {
    expect(hrefs(render({}, false))).not.toContain(FINES);
  });

  it('com a busca ligada o atalho aparece', () => {
    expect(hrefs(render({}))).toContain(FINES);
  });

  it('sem os dados da empresa não sobra cartão vazio', () => {
    const el = render({ name: null, canEdit: false, loadError: 'Falhou' });
    expect(el.querySelector('[data-company-hero]')).toBeNull();
    expect(el.querySelector('[data-retry]')).not.toBeNull();
  });
});

describe('Perfil, visual novo', () => {
  const PERSON = {
    name: 'Marina',
    initials: 'M',
    email: 'owner@exemplo.test',
    role: 'Dono',
    documentType: 'CPF',
    document: '—',
    companyName: 'Locadora Exemplo',
    companies: [{ id: '1', name: 'Locadora Exemplo', role: 'Dono', active: true }],
  };

  it('mantém tour e sair, e sem plano não há botão de assinatura', () => {
    const fixture = renderNext(ProfileNext, { ...PERSON, plan: null }, [provideRouter([])]);
    const el: HTMLElement = fixture.nativeElement;
    let left = 0;
    fixture.componentInstance.logout.subscribe(() => left++);
    el.querySelector<HTMLButtonElement>('[data-logout]')!.click();
    expect(left).toBe(1);
    expect(el.querySelector('[data-replay-tour]')).not.toBeNull();
    expect(el.querySelector('[data-testid="billing-cta"]')).toBeNull();
  });
});

describe('Membros, visual novo', () => {
  it('o chip de perfil devolve o acesso escolhido', () => {
    const fixture = renderNext(MembersToolbarNext, { query: '', access: '', status: '' });
    const el: HTMLElement = fixture.nativeElement;
    const chip = [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Dono');
    chip!.click();
    expect(fixture.componentInstance.access()).toBe('OWNER');
  });

  it('a situação fica à vista, filtra na hora e volta para "todas"', () => {
    const fixture = renderNext(MembersToolbarNext, { query: '', access: '', status: '' });
    const el: HTMLElement = fixture.nativeElement;
    const field = el.querySelector<HTMLSelectElement>('[data-members-status] select')!;
    const read = () => el.querySelector('[data-pill-text]')?.textContent?.trim();
    const pick = (value: string) => {
      field.value = value;
      field.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    expect(field.getAttribute('aria-label')).toBe('Situação');
    expect(read()).toBe('Situação: todas');
    pick('PENDING');
    expect(fixture.componentInstance.status()).toBe('PENDING');
    expect(read()).toBe('Convite enviado');
    pick('');
    expect(fixture.componentInstance.status()).toBe('');
  });

  const NUMBERS = { total: 4, management: 1, drivers: 3, pending: 2 };
  const cards = (inputs: Record<string, unknown> = {}) => {
    const el: HTMLElement = renderNext(MembersKpis, { ...NUMBERS, ...inputs }).nativeElement;
    return [...el.querySelectorAll<HTMLElement>('[data-kpi]')];
  };
  const words = (card: HTMLElement) => card.textContent!.replace(/\s+/g, ' ').trim();

  it('os quatro cartões são os das listas, na ordem laranja, branco, azul e escuro', () => {
    const all = cards();
    expect(all.map((c) => c.dataset['kpi'])).toEqual(['total', 'management', 'drivers', 'pending']);
    TestBed.resetTestingModule();
    const reference: HTMLElement = renderNext(ListKpiCards, {
      cards: historyKpis({ total: 4, people: 1, money: 1, records: 3, deletions: 2 }),
    }).nativeElement;
    const paint = (c: HTMLElement) => c.className.split(' ').filter((n) => n.includes('bg-')).join();
    expect(all.map(paint)).toEqual(
      [...reference.querySelectorAll<HTMLElement>('[data-kpi]')].map(paint),
    );
    expect(new Set(all.map(paint)).size).toBe(4);
  });

  it('anel só onde a parte do total é verdade', () => {
    const rings = cards().map((c) => c.querySelector('[data-kpi-ring]')?.textContent?.trim() ?? null);
    expect(rings).toEqual([null, '25%', '75%', null]);
  });

  it('sem motorista não há anel vazio; convites sem resposta são um traço', () => {
    const [, management, drivers, pending] = cards({ total: 1, drivers: 0, pending: null });
    expect(management.querySelector('[data-kpi-ring]')?.textContent?.trim()).toBe('100%');
    expect(drivers.querySelector('[data-kpi-ring]')).toBeNull();
    expect(words(pending)).toMatch(/^Convites/);
    expect(words(pending)).not.toMatch(/\d/);
  });

  it('o convite vencido é dito, e carregando não há número', () => {
    // They are not among the pending of the number: "Mais" says so.
    expect(words(cards({ expired: 1 })[3])).toContain('Mais 1 expirado para reenviar');
    TestBed.resetTestingModule();
    expect(words(cards({ expired: 2 })[3])).toContain('Mais 2 expirados para reenviar');
    TestBed.resetTestingModule();
    expect(cards({ loading: true }).map(words).join()).not.toMatch(/\d/);
  });
});
