import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, of, throwError } from 'rxjs';
import { MockInstance, beforeEach, describe, expect, it, vi } from 'vitest';

import { LayoutStore } from '../../components/core/layouts/layout.store';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { OwnersService } from '../../services/owners.service';
import { UiNext } from '../../services/ui-next.service';
import { Owner, OwnerPayoutSummary } from '../../types/owner.types';
import { OwnersList } from './owners-list';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

function owner(id: string, name: string, cars: number, complete = true): Owner {
  return {
    id,
    createdDate: '2026-03-02T10:00:00',
    fullName: name,
    cpfMasked: '***.***.**X-56',
    cnpjMasked: null,
    phone: '11984123377',
    email: null,
    pixKeyMasked: 'a***@exemplo.com',
    feeType: 'PERCENT',
    feeValue: 1500,
    payoutFrequency: 'MONTHLY',
    administratorName: null,
    consentAt: '2026-03-02T10:00:00',
    vehicleCount: cars,
    complete,
  };
}

const SUMMARY: OwnerPayoutSummary = {
  month: '2026-12',
  pendingCents: 486577,
  pendingCount: 1,
  paidCents: 298050,
  paidCount: 1,
  ownerCount: 2,
  owners: [
    { ownerId: 'a', ownerName: 'Antônio Ribeiro', month: '2026-12', carCount: 3, totalCents: 486577, status: 'PARTIAL', paidAt: null, carriedFromEarlierCents: 0, openCents: 120000, periods: [] },
    { ownerId: 'm', ownerName: 'Marta Souza', month: '2026-12', carCount: 2, totalCents: 298050, status: 'PAID', paidAt: '2026-12-06T10:00:00', carriedFromEarlierCents: 0, openCents: 0, periods: [] },
  ],
};

describe('OwnersList', () => {
  it('o mês e o que falta repassar vêm do back, sem soma na tela', () => {
    const { el } = setup({ mobile: true });
    const cards = [...el.querySelectorAll('[data-owner-card]')];
    const antonio = cards.find((c) => c.textContent?.includes('Antônio')) as HTMLElement;
    expect(antonio.textContent?.replace(/\s/g, ' ')).toContain('R$ 4.865,77');
    expect(antonio.querySelector('[data-owner-open-cents]')?.textContent?.replace(/\s/g, ' ')).toContain(
      'falta R$ 1.200,00',
    );
    expect(antonio.textContent).toContain('Pago em parte');
  });

  let summary: ReturnType<typeof vi.fn>;
  let navigate: MockInstance<Router['navigate']>;

  function setup(opts: { over?: Partial<OwnerPayoutSummary>; mobile?: boolean; query?: Record<string, string>; uiNext?: Pick<UiNext, 'on' | 'enterShell'> } = {}) {
    TestBed.resetTestingModule();
    summary = vi.fn().mockReturnValue(of({ ...SUMMARY, ...opts.over }));
    TestBed.configureTestingModule({
      imports: [OwnersList],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ApiErrorService,
        ...(opts.uiNext ? [{ provide: UiNext, useValue: opts.uiNext }] : []),
        { provide: LayoutStore, useValue: { isMobile: signal(opts.mobile ?? false) } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(opts.query ?? {}) } },
        },
        {
          provide: OwnersService,
          useValue: {
            list: () =>
              of([
                owner('a', 'Antônio Ribeiro', 3),
                owner('m', 'Marta Souza', 2),
                owner('s', 'Sérgio Matos', 0, false),
              ]),
            remove: vi.fn().mockReturnValue(of(void 0)),
          },
        },
        { provide: OwnerPayoutPeriodsService, useValue: { month: summary, due: () => of([]) } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(OwnersList);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const names = (el: HTMLElement, sel: string) =>
    Array.from(el.querySelectorAll(sel)).map((r) => text(r.querySelector('[data-owner-name]')));
  const kpi = (el: HTMLElement, key: string) => el.querySelector(`[data-kpi="${key}"]`) as HTMLElement;

  beforeEach(() => TestBed.resetTestingModule());

  it('uma página só, sem abas: mês no topo, números do mês e a Lista', () => {
    const { el } = setup();
    expect(el.querySelector('[role="tablist"]')).toBeNull();
    expect(el.querySelector('#owners-month')).not.toBeNull();
    expect(text(el.querySelector('[data-new-owner]'))).toBe('Novo proprietário');
    expect(summary).toHaveBeenCalledTimes(1);
  });

  it('com os totais novos do back, o topo mostra o que falta com a diferença e o que foi pago de verdade', () => {
    const { el } = setup({ over: { toPayCents: 128000, toPayCount: 2, paidAmountCents: 290000 } });
    expect(text(kpi(el, 'pending'))).toContain('R$ 1.280,00');
    expect(text(kpi(el, 'pending'))).toContain('para 2 proprietários');
    expect(text(kpi(el, 'paid'))).toContain('R$ 2.900,00');
  });

  it('os quatro números: falta, já repassado, proprietários com carros e cadastros incompletos', () => {
    const { el } = setup();
    expect(text(kpi(el, 'pending'))).toContain('R$ 4.865,77');
    expect(text(kpi(el, 'pending'))).toContain('para 1 proprietário');
    expect(text(kpi(el, 'paid'))).toContain('R$ 2.980,50');
    expect(text(kpi(el, 'paid'))).toContain('para 1');
    expect(text(kpi(el, 'owners'))).toContain('2');
    expect(text(kpi(el, 'owners'))).toContain('5 carros');
    expect(text(kpi(el, 'incomplete'))).toContain('1');
    expect(text(el.querySelector('[data-owners-count]'))).toBe('3 proprietários · 5 carros');
  });

  it('no celular, um cartão por proprietário com valor do mês, chip e Cadastro incompleto', () => {
    const { el } = setup({ mobile: true });
    const cards = el.querySelectorAll('[data-owner-card]');
    expect(cards.length).toBe(3);
    expect(el.querySelector('[data-owner-row]')).toBeNull();
    const antonio = Array.from(cards).find((c) => text(c).includes('Antônio'))!;
    expect(text(antonio)).toContain('3 carros');
    expect(text(antonio)).toContain('R$ 4.865,77');
    expect(text(antonio)).toContain('Pago em parte');
    expect(antonio.querySelector('[data-incomplete-chip]')).toBeNull();
    const sergio = Array.from(cards).find((c) => text(c).includes('Sérgio'))!;
    expect(sergio.querySelector('[data-incomplete-chip]')).not.toBeNull();
    expect(sergio.querySelector('[data-owner-open]')?.getAttribute('href')).toBe('/proprietarios/s');
  });

  it('no computador, a tabela com valor do mês, situação e cadastro', () => {
    const { el } = setup();
    const rows = el.querySelectorAll('[data-owner-row]');
    expect(rows.length).toBe(3);
    expect(el.querySelector('[data-owner-card]')).toBeNull();
    expect(text(el.querySelector('thead'))).toContain('Repasse de');
    const marta = Array.from(rows).find((r) => text(r).includes('Marta'))!;
    expect(text(marta)).toContain('R$ 2.980,50');
    expect(text(marta)).toContain('Repassado');
    expect(text(marta)).toContain('Completo');
  });

  it('o filtro Situação filtra a lista, inclusive por cadastro incompleto', () => {
    const { fixture, el } = setup();
    const select = el.querySelector('[data-filter-status]') as HTMLSelectElement;
    select.value = 'INCOMPLETE';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(names(el, '[data-owner-row]')).toEqual(['Sérgio Matos']);
    expect(text(el.querySelector('[data-owners-count]'))).toBe('1 proprietário encontrado');
    (el.querySelector('[data-clear-filters]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-owner-row]').length).toBe(3);
  });

  it('a busca filtra pelo nome', () => {
    const { fixture, el } = setup();
    const input = el.querySelector('#owners-search') as HTMLInputElement;
    input.value = 'marta';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(names(el, '[data-owner-row]')).toEqual(['Marta Souza']);
  });

  it('tocar num número filtra a lista e o filtro mostra a escolha', () => {
    const { fixture, el } = setup();
    const select = el.querySelector('[data-filter-status]') as HTMLSelectElement;

    kpi(el, 'pending').click();
    fixture.detectChanges();
    expect(names(el, '[data-owner-row]')).toEqual(['Antônio Ribeiro']);
    expect(select.value).toBe('PENDING');

    kpi(el, 'paid').click();
    fixture.detectChanges();
    expect(names(el, '[data-owner-row]')).toEqual(['Marta Souza']);
    expect(select.value).toBe('PAID');

    kpi(el, 'incomplete').click();
    fixture.detectChanges();
    expect(names(el, '[data-owner-row]')).toEqual(['Sérgio Matos']);
    expect(select.value).toBe('INCOMPLETE');

    kpi(el, 'owners').click();
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-owner-row]').length).toBe(3);
    expect(select.value).toBe('ALL');
  });

  it('trocar o mês busca o resumo daquele mês', () => {
    const { fixture, el } = setup();
    const select = el.querySelector('#owners-month') as HTMLSelectElement;
    const previous = select.options[1].value;
    select.value = previous;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(summary).toHaveBeenLastCalledWith(previous);
  });

  it('link antigo da aba Repasses cai nesta página e limpa o ?aba do endereço', () => {
    const { el } = setup({ query: { aba: 'repasses' } });
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { aba: null }, replaceUrl: true }),
    );
    expect(el.querySelector('[data-kpi="pending"]')).not.toBeNull();
    expect(el.querySelectorAll('[data-owner-row]').length).toBe(3);
  });
  const pickPrevious = (fixture: { detectChanges(): void }, el: HTMLElement) => {
    const select = el.querySelector('#owners-month') as HTMLSelectElement;
    select.value = select.options[1].value;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };

  it('ordem da antiga aba Repasses: falta repassar primeiro, depois pelo nome', () => {
    const { el } = setup();
    expect(names(el, '[data-owner-row]')).toEqual(['Antônio Ribeiro', 'Marta Souza', 'Sérgio Matos']);
  });

  it('enquanto um mês novo carrega, a lista mostra o esqueleto e não "Nenhum resultado"', () => {
    const { fixture, el } = setup();
    kpi(el, 'pending').click();
    summary.mockReturnValue(NEVER);
    pickPrevious(fixture, el);
    expect(el.querySelector('[data-empty-search]')).toBeNull();
    expect(el.querySelector('[data-list-skeleton]')).not.toBeNull();
  });

  it('resumo do mês que falha encerra o esqueleto e mostra o erro; o próximo mês limpa o erro', () => {
    const { fixture, el } = setup();
    summary.mockReturnValue(throwError(() => new Error('boom')));
    pickPrevious(fixture, el);
    expect(el.querySelector('app-alert-banner')).not.toBeNull();
    expect(kpi(el, 'pending').querySelector('.animate-pulse')).toBeNull();
    expect(el.querySelector('[data-list-skeleton]')).toBeNull();

    summary.mockReturnValue(of(SUMMARY));
    const select = el.querySelector('#owners-month') as HTMLSelectElement;
    select.value = select.options[2].value;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(el.querySelector('app-alert-banner')).toBeNull();
    expect(text(kpi(el, 'pending'))).toContain('R$ 4.865,77');
  });

  it('o visual novo é desligado com a página aberta: a lista de hoje carrega, sem ficar no esqueleto', () => {
    const on = signal(true);
    const { fixture, el } = setup({ mobile: true, uiNext: { on, enterShell: () => () => undefined } });
    on.set(false);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-owner-card]').length).toBe(3);
  });
});
