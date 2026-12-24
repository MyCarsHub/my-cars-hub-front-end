import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { FineLookupSettingsService } from '../../services/fine-lookup-settings.service';
import { renderNext } from '../../services/ui-next.testing';
import { ProfileNext } from '../profile/profile-next';
import { CompanyHubNext } from './company-hub-next';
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

  it('a situação escolhida e não aplicada some ao reabrir os filtros', () => {
    const fixture = renderNext(MembersToolbarNext, { query: '', access: '', status: '' });
    const el: HTMLElement = fixture.nativeElement;
    const toolbar = fixture.componentInstance as unknown as {
      open: { set(v: boolean): void };
      draft: { (): string; set(v: string): void };
    };
    const openFilters = () => {
      el.querySelector<HTMLButtonElement>('app-filter-button button')!.click();
      fixture.detectChanges();
    };
    openFilters();
    toolbar.draft.set('PENDING');
    toolbar.open.set(false);
    fixture.detectChanges();
    openFilters();
    expect(toolbar.draft()).toBe('');
  });
});
