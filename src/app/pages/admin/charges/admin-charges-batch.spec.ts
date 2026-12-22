import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../../services/api-error.service';
import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { ImpersonationService } from '../../../services/impersonation.service';
import { NotificationService } from '../../../services/notification.service';
import { provideUiNextOn } from '../../../services/ui-next.testing';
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

type Harness = {
  fixture: { detectChanges(): void };
  q: <T extends Element = HTMLElement>(sel: string) => T | null;
  pick: (sel: string, value: string) => void;
  search: (text: string) => void;
  toggleInternal: () => void;
  startSelection: () => void;
};

describe('AdminCharges: filtros, ordem e lote', () => {
  let list: ReturnType<typeof vi.fn>;
  let retryable: ReturnType<typeof vi.fn>;
  let retryInBatch: ReturnType<typeof vi.fn>;
  let granted: Set<AdminCapabilityCode> | null;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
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
    const search = (text: string) => {
      const input = q<HTMLInputElement>('[data-list-search]')!;
      input.value = text;
      input.dispatchEvent(new Event('input'));
      vi.advanceTimersByTime(300);
      fixture.detectChanges();
    };
    const toggleInternal = () => {
      const box = q<HTMLInputElement>('[data-testid="toggle-internal"]')!;
      box.checked = !box.checked;
      box.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    return { fixture, el, q, pick, startSelection, search, toggleInternal };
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

  it('sem escolher Ordenar não vai sort (ordem padrão da aba) e o select mostra esse padrão', () => {
    const { q, pick } = render();
    expect(list.mock.calls[0][0].sort).toBeNull();
    const sort = q<HTMLSelectElement>('[data-testid="sort"]')!;
    expect(sort.selectedOptions[0].textContent).toContain('Vencimento, mais tarde primeiro (padrão)');

    pick('[data-testid="sort"]', 'DUE_ASC');
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'DUE_ASC' }));
    pick('[data-testid="sort"]', '');
    expect(list.mock.calls.at(-1)![0].sort).toBeNull();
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

  describe('no visual novo', () => {
    const count = (h: Pick<Harness, 'q'>) => h.q('[data-filter-count]')?.textContent ?? null;

    function renderNext() {
      TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
      const h = render();
      h.q<HTMLButtonElement>('app-filter-button button')!.click();
      h.fixture.detectChanges();
      return h;
    }

    it('o botão Filtros não conta a ordem: um filtro e a ordem trocada são 1', () => {
      const h = renderNext();
      h.pick('[data-testid="sort"]', 'COMPANY_ASC');
      expect(count(h)).toBeNull();
      h.pick('[data-testid="filter-kind"]', 'CAUCAO');
      expect(count(h)).toBe('1');
    });

    it('"Incluir empresas internas" conta como filtro e sai no Limpar filtros', () => {
      const h = renderNext();
      h.toggleInternal();
      expect(count(h)).toBe('1');
      h.pick('[data-testid="filter-kind"]', 'CAUCAO');
      expect(count(h)).toBe('2');

      h.q<HTMLButtonElement>('[data-list-clear]')!.click();
      h.fixture.detectChanges();
      expect(list).toHaveBeenLastCalledWith(
        expect.objectContaining({ includeInternal: false, kind: null }),
      );
      expect(count(h)).toBeNull();
      expect(h.q('[data-list-clear]')).toBeNull();
    });
  });

  it('hoje "Incluir empresas internas" sozinha não mostra Limpar filtros', () => {
    const h = render();
    h.toggleInternal();
    expect(h.q('[data-list-clear]')).toBeNull();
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

    expect(retryable).toHaveBeenCalledWith(expect.objectContaining({ q: null, status: null }), false, null);
    const cards = Array.from(el.querySelectorAll('[data-card]')) as HTMLElement[];
    expect(cards[0].querySelector('app-actions-menu')).toBeNull();
    const boxes = cards.map((c) => c.querySelector('[data-testid="row-pick"]') as HTMLInputElement);
    expect(boxes[0].disabled).toBe(false);
    expect(boxes[1].disabled).toBe(true);
    expect(cards[1].querySelector('[data-testid="row-blocked"]')?.textContent).toContain('Venceu: fica de fora do lote');
    expect(q('[data-testid="select-all-row"]')?.textContent).toContain('Selecionar todas que podem (2)');
    expect(q('[data-testid="select-all-note"]')?.textContent).toContain('1 não pode ser tentada de novo.');
    expect(q('[data-testid="select-all-note"]')?.textContent).not.toContain('vencida');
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

  it('filtro mudou no modo seleção: limpa a escolha e recalcula quem pode com o filtro novo', () => {
    const { q, pick, fixture, startSelection } = render();
    startSelection();
    (q('[data-testid="row-pick"]') as HTMLInputElement).click();
    fixture.detectChanges();
    expect(q('[data-testid="batch-bar-text"]')?.textContent).toContain('1 selecionada');

    pick('[data-testid="filter-company"]', 'co-1');

    expect(retryable).toHaveBeenLastCalledWith(expect.objectContaining({ companyId: 'co-1' }), false, null);
    expect(q('[data-testid="batch-bar-text"]')?.textContent).toContain('0 selecionadas');
    expect((q('[data-testid="batch-run"]') as HTMLButtonElement).disabled).toBe(true);
    expect((q('[data-testid="row-pick"]') as HTMLInputElement).checked).toBe(false);
  });

  for (const [name, change] of [
    ['busca', (h: Harness) => h.search('manolo')],
    ['Situação', (h: Harness) => h.pick('[data-testid="filter-status"]', 'FAILED')],
    ['Tipo', (h: Harness) => h.pick('[data-testid="filter-kind"]', 'CAUCAO')],
    ['Vencimento', (h: Harness) => h.pick('[data-testid="filter-due"]', 'TODAY')],
    ['internas', (h: Harness) => h.toggleInternal()],
  ] as const) {
    it(`trocar ${name} no modo seleção limpa a escolha`, () => {
      const h = render();
      h.startSelection();
      (h.q('[data-testid="select-all"]') as HTMLInputElement).click();
      h.fixture.detectChanges();
      expect(h.q('[data-testid="batch-bar-text"]')?.textContent).toContain('2 selecionadas');

      change(h);

      expect(h.q('[data-testid="batch-bar-text"]')?.textContent).toContain('0 selecionadas');
    });
  }

  it('trocar só Ordenar mantém a escolha e pede o teto na ordem nova', () => {
    const { q, pick, startSelection, fixture } = render();
    startSelection();
    (q('[data-testid="row-pick"]') as HTMLInputElement).click();
    fixture.detectChanges();

    pick('[data-testid="sort"]', 'AMOUNT_DESC');

    expect(q('[data-testid="batch-bar-text"]')?.textContent).toContain('1 selecionada');
    expect(retryable).toHaveBeenLastCalledWith(expect.any(Object), false, 'AMOUNT_DESC');
  });

  it('"Selecionar todas que podem" SUBSTITUI a escolha pelo conjunto do filtro de agora (não soma)', () => {
    // Com teto, o servidor não diz quais ficam de fora: ch-1 (fora dos itens) pode ser marcada à mão.
    retryable.mockReturnValue(of({ items: [RETRYABLE.items[1]], total: 340 }));
    const { q, fixture, startSelection } = render();
    startSelection();
    (q('[data-testid="row-pick"]') as HTMLInputElement).click();
    fixture.detectChanges();
    expect(q('[data-testid="batch-bar-text"]')?.textContent).toContain('1 selecionada');

    (q('[data-testid="select-all"]') as HTMLInputElement).click();
    fixture.detectChanges();

    // Somar daria "2 selecionadas · R$ 1.000,00".
    expect(q('[data-testid="batch-bar-text"]')?.textContent?.replace(/\s/g, ' ')).toContain('1 selecionada · R$ 250,00');
    expect((q('[data-testid="row-pick"]') as HTMLInputElement).checked).toBe(false);

    (q('[data-testid="select-all"]') as HTMLInputElement).click();
    fixture.detectChanges();
    expect(q('[data-testid="batch-bar-text"]')?.textContent).toContain('0 selecionadas');
  });

  it('enquanto o filtro novo carrega, nada do filtro anterior pode ser marcado nem rodado', () => {
    const { q, pick, fixture, startSelection } = render();
    startSelection();
    // As respostas do filtro novo ainda não chegaram (Render frio).
    list.mockReturnValue(new Subject());
    retryable.mockReturnValue(new Subject());

    pick('[data-testid="filter-company"]', 'co-2');

    const selectAll = q('[data-testid="select-all"]') as HTMLInputElement;
    expect(selectAll.disabled).toBe(true);
    expect(q('[data-testid="select-all-row"]')?.textContent).toContain('Selecionar todas que podem (0)');
    const box = q('[data-testid="row-pick"]') as HTMLInputElement;
    expect(box.disabled).toBe(true);
    selectAll.click();
    box.click();
    fixture.detectChanges();
    expect(q('[data-testid="batch-bar-text"]')?.textContent).toContain('0 selecionadas');
    expect((q('[data-testid="batch-run"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('trocar Ordenar mantém a escolha mas trava o lote até a lista nova chegar', () => {
    const { q, pick, fixture, startSelection } = render();
    startSelection();
    (q('[data-testid="row-pick"]') as HTMLInputElement).click();
    fixture.detectChanges();
    list.mockReturnValue(new Subject());
    retryable.mockReturnValue(new Subject());

    pick('[data-testid="sort"]', 'AMOUNT_DESC');

    expect(q('[data-testid="batch-bar-text"]')?.textContent).toContain('1 selecionada');
    expect((q('[data-testid="batch-run"]') as HTMLButtonElement).disabled).toBe(true);
    expect((q('[data-testid="select-all"]') as HTMLInputElement).disabled).toBe(true);
  });

  it('com a lista inteira do servidor, linha que ele não devolveu fica com a caixa apagada', () => {
    retryable.mockReturnValue(of({ items: [RETRYABLE.items[1]], total: 1 }));
    const { el, startSelection } = render();
    startSelection();
    const card = el.querySelector('[data-card]') as HTMLElement;
    expect((card.querySelector('[data-testid="row-pick"]') as HTMLInputElement).disabled).toBe(true);
    expect(card.querySelector('[data-testid="row-blocked"]')?.textContent).toContain('Não pode ser tentada de novo');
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
    vi.advanceTimersByTime(400);
    fixture.detectChanges();
    expect(q('[data-testid="batch-bar"]')).toBeNull();
    expect(document.querySelector('[data-testid="batch-retry-sheet"]')).toBeNull();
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
