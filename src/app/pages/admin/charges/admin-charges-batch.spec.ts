import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../../services/api-error.service';
import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { ImpersonationService } from '../../../services/impersonation.service';
import { NotificationService } from '../../../services/notification.service';
import type {
  AdminChargeListItem,
  AdminChargesPage,
  AdminRetryableCharges,
} from '../../../types/admin-charges.types';
import type { AdminCapabilityCode } from '../../../types/admin-roles.types';
import { AdminContactService } from '../contact/admin-contact.service';
import { AdminCharges } from './admin-charges';
import { AdminChargesService } from './admin-charges.service';

function row(id: string, over: Partial<AdminChargeListItem> = {}): AdminChargeListItem {
  return {
    chargeId: id,
    rentalId: 'rt-' + id,
    rentalStatus: 'ACTIVE',
    kind: 'RENTAL_PERIOD',
    status: 'FAILED',
    amountCents: 75000,
    dueDate: '2026-12-08',
    daysOverdue: -6,
    failureCode: null,
    failureReason: 'Não foi possível criar a cobrança no Asaas.',
    companyId: 'co-1',
    companyName: 'Clube do Manolo',
    companyInternal: false,
    driverId: null,
    driverName: 'Motorista do aluguel novo',
    driverPhoneMasked: null,
    ...over,
  };
}

const PAGE: AdminChargesPage = {
  tab: 'FAILED',
  includeInternal: false,
  content: [
    row('ch-1'),
    row('ch-2', { companyName: 'Locadora Horizonte', dueDate: '2026-11-25', daysOverdue: 7, kind: 'CAUCAO', amountCents: 50000 }),
  ],
  page: 0,
  size: 20,
  total: 3,
  failedCount: 3,
  overdueCount: 4,
  companyOptions: [
    { companyId: 'co-1', companyName: 'Clube do Manolo' },
    { companyId: 'co-2', companyName: 'Locadora Horizonte' },
  ],
};

/** ch-9 está em outra página: "Selecionar todas que podem" cobre todas as páginas. */
const RETRYABLE: AdminRetryableCharges = {
  items: [
    { chargeId: 'ch-1', companyName: 'Clube do Manolo', driverName: null, kind: 'RENTAL_PERIOD', amountCents: 75000, dueDate: '2026-12-08' },
    { chargeId: 'ch-9', companyName: 'Clube do Manolo', driverName: null, kind: 'RENTAL_PERIOD', amountCents: 25000, dueDate: '2026-12-03' },
  ],
  total: 2,
};

describe('AdminCharges: filtros, ordem e lote', () => {
  let list: ReturnType<typeof vi.fn>;
  let retryable: ReturnType<typeof vi.fn>;
  let retryInBatch: ReturnType<typeof vi.fn>;
  let granted: Set<AdminCapabilityCode> | null;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 02/12/2026 às 01:30 em UTC ainda é 01/12 em São Paulo.
    vi.setSystemTime(new Date('2026-12-02T01:30:00Z'));
    granted = null;
    list = vi.fn().mockReturnValue(of(PAGE));
    retryable = vi.fn().mockReturnValue(of(RETRYABLE));
    retryInBatch = vi.fn().mockReturnValue(
      of({ chargeId: 'x', action: 'RETRY', outcome: 'RETRIED', status: 'PENDING', done: true, hint: null, adoptedExisting: false }),
    );
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AdminCharges],
      providers: [
        provideRouter([]),
        ApiErrorService,
        { provide: AdminChargesService, useValue: { list, retryable, retryInBatch } },
        {
          provide: AdminCapabilitiesService,
          useValue: { can: (c: AdminCapabilityCode) => granted === null || granted.has(c), ensureLoaded: () => of(null) },
        },
        { provide: AdminContactService, useValue: { reveal: vi.fn() } },
        { provide: ImpersonationService, useValue: { start: vi.fn() } },
        { provide: NotificationService, useValue: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() } },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  function render() {
    const fixture = TestBed.createComponent(AdminCharges);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const q = <T extends Element = HTMLElement>(sel: string) => el.querySelector(sel) as T | null;
    const pick = (sel: string, value: string) => {
      const s = q<HTMLSelectElement>(sel)!;
      s.value = value;
      s.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    const startSelection = () => {
      (q('[data-testid="charges-top-menu"] button[aria-haspopup="menu"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      (document.querySelector('[data-testid="menu-start-selection"]') as HTMLButtonElement).click();
      fixture.detectChanges();
    };
    return { fixture, el, q, pick, startSelection };
  }

  it('cada select manda o filtro ao servidor e volta à primeira página', () => {
    const { pick } = render();

    pick('[data-testid="filter-status"]', 'FAILED');
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'FAILED', page: 0 }));
    pick('[data-testid="filter-kind"]', 'CAUCAO');
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'CAUCAO' }));
    pick('[data-testid="filter-company"]', 'co-2');
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ companyId: 'co-2' }));
    pick('[data-testid="sort"]', 'AMOUNT_DESC');
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'AMOUNT_DESC' }));
  });

  it('Vencimento conta os dias em São Paulo: Hoje, Próximos 7 dias, Este mês', () => {
    const { pick } = render();

    pick('[data-testid="filter-due"]', 'TODAY');
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ dueFrom: '2026-12-01', dueTo: '2026-12-01' }));
    pick('[data-testid="filter-due"]', 'NEXT_7_DAYS');
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ dueFrom: '2026-12-01', dueTo: '2026-12-08' }));
    pick('[data-testid="filter-due"]', 'THIS_MONTH');
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ dueFrom: '2026-12-01', dueTo: '2026-12-31' }));
  });

  it('"Escolher datas" abre De / Até já com este mês, e mudar uma data refiltra', () => {
    const { pick, q, fixture } = render();
    expect(q('[data-testid="due-range"]')).toBeNull();

    pick('[data-testid="filter-due"]', 'CUSTOM');
    const inputs = Array.from(q('[data-testid="due-range"]')!.querySelectorAll('input')) as HTMLInputElement[];
    expect(inputs.map((i) => i.value)).toEqual(['2026-12-01', '2026-12-31']);

    inputs[0].value = '2026-11-15';
    inputs[0].dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ dueFrom: '2026-11-15', dueTo: '2026-12-31' }));
  });

  it('"Limpar filtros" aparece com filtro e devolve tudo ao padrão (a ordem fica)', () => {
    const { pick, q, fixture } = render();
    expect(q('[data-list-clear]')).toBeNull();

    pick('[data-testid="sort"]', 'COMPANY_ASC');
    expect(q('[data-list-clear]')).toBeNull();
    pick('[data-testid="filter-kind"]', 'CAUCAO');
    (q('[data-list-clear]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(list).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: null, status: null, companyId: null, q: null, sort: 'COMPANY_ASC' }),
    );
    expect(q('[data-list-clear]')).toBeNull();
  });

  it('o ⋮ do topo só ativa "Selecionar para tentar de novo" na aba Com falha', () => {
    const { q, fixture } = render();
    (q('[data-testid="tab-overdue"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    (q('[data-testid="charges-top-menu"] button[aria-haspopup="menu"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect((document.querySelector('[data-testid="menu-start-selection"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('sem a permissão de agir em cobrança não há ⋮ do topo', () => {
    granted = new Set<AdminCapabilityCode>(['asaas.comparar']);
    const { q } = render();
    expect(q('[data-testid="charges-top-menu"]')).toBeNull();
  });

  it('modo seleção: caixa por linha, ⋮ da linha some, vencida fica com a caixa apagada', () => {
    const { el, q, startSelection } = render();
    expect(el.querySelectorAll('[data-card] app-actions-menu').length).toBeGreaterThan(0);

    startSelection();

    expect(retryable).toHaveBeenCalledWith(expect.objectContaining({ q: null, status: null }), false);
    const cards = Array.from(el.querySelectorAll('[data-card]')) as HTMLElement[];
    expect(cards[0].querySelector('app-actions-menu')).toBeNull();
    const boxes = cards.map((c) => c.querySelector('[data-testid="row-pick"]') as HTMLInputElement);
    expect(boxes[0].disabled).toBe(false);
    expect(boxes[1].disabled).toBe(true);
    expect(cards[1].querySelector('[data-testid="row-blocked"]')?.textContent).toContain('Venceu: fica de fora do lote');
    expect(q('[data-testid="select-all-row"]')?.textContent).toContain('Selecionar todas que podem (2)');
    expect(q('[data-testid="select-all-note"]')?.textContent).toContain('1 vencida fica de fora: vencida é prova.');
    expect((q('[data-testid="batch-run"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('"Selecionar todas que podem" marca as de todas as páginas; a barra soma contagem e total', () => {
    const { q, fixture, startSelection } = render();
    startSelection();

    (q('[data-testid="select-all"]') as HTMLInputElement).click();
    fixture.detectChanges();

    expect(q('[data-testid="batch-bar-text"]')?.textContent?.replace(/\s/g, ' ')).toContain('2 selecionadas · R$ 1.000,00');
    expect((q('[data-testid="row-pick"]') as HTMLInputElement).checked).toBe(true);

    (q('[data-testid="row-pick"]') as HTMLInputElement).click();
    fixture.detectChanges();
    expect(q('[data-testid="batch-bar-text"]')?.textContent?.replace(/\s/g, ' ')).toContain('1 selecionada · R$ 250,00');
  });

  it('com mais que o teto do servidor, a cópia diz quantas marca', () => {
    retryable.mockReturnValue(of({ items: RETRYABLE.items, total: 340 }));
    const { q, startSelection } = render();
    startSelection();
    expect(q('[data-testid="select-all-note"]')?.textContent).toContain('Marca as primeiras 2 de 340');
  });

  it('filtro mudou no modo seleção: recalcula quem pode com o filtro novo', () => {
    const { pick, startSelection } = render();
    startSelection();
    pick('[data-testid="filter-company"]', 'co-1');
    expect(retryable).toHaveBeenLastCalledWith(expect.objectContaining({ companyId: 'co-1' }), false);
  });

  it('Tentar de novo abre a folha, roda pelo vencimento e recarrega a lista; fechar sai da seleção', () => {
    const { q, fixture, startSelection } = render();
    startSelection();
    (q('[data-testid="select-all"]') as HTMLInputElement).click();
    fixture.detectChanges();
    const loadsBefore = list.mock.calls.length;

    (q('[data-testid="batch-run"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(retryInBatch.mock.calls.map((c) => c[0])).toEqual(['ch-9', 'ch-1']);
    expect(list.mock.calls.length).toBe(loadsBefore + 1);
    expect(document.querySelector('[data-testid="batch-retry-sheet"]')).not.toBeNull();

    (document.querySelector('[data-testid="batch-close"]') as HTMLButtonElement).click();
    vi.useRealTimers();
    return new Promise<void>((resolve) =>
      setTimeout(() => {
        fixture.detectChanges();
        expect(q('[data-testid="batch-bar"]')).toBeNull();
        expect(document.querySelector('[data-testid="batch-retry-sheet"]')).toBeNull();
        resolve();
      }, 400),
    );
  });

  it('Cancelar sai da seleção e o ⋮ da linha volta', () => {
    const { el, q, fixture, startSelection } = render();
    startSelection();
    (q('[data-testid="batch-cancel"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(q('[data-testid="batch-bar"]')).toBeNull();
    expect(el.querySelector('[data-testid="row-pick"]')).toBeNull();
    expect(el.querySelectorAll('[data-card] app-actions-menu').length).toBeGreaterThan(0);
  });
});
