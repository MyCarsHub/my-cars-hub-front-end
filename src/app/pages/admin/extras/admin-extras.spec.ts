import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BOTTOM_SHEET_LEAVE_MS } from '../../../components/core/bottom-sheet/bottom-sheet';
import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { NotificationService } from '../../../services/notification.service';
import type { AdminCapabilityCode } from '../../../types/admin-roles.types';
import type {
  ExtraChargeAttention,
  ExtraChargePoster,
  ExtraChargeRow,
} from '../../../types/admin-extra-charges.types';
import { AdminExtras } from './admin-extras';
import { AdminExtrasService } from './admin-extras.service';

const FAILED: ExtraChargeRow = {
  id: 'x-1',
  companyId: 'co-1',
  companyName: 'Clube do Manolo',
  kind: 'FINES_FREQUENCY_WEEKLY',
  periodMonth: '2027-01-01',
  quantity: 4,
  unitCents: 1890,
  amountCents: 7560,
  status: 'FAILED',
  reason: 'MAX_ATTEMPTS:UNEXPECTED:SocketTimeoutException',
  attempts: 10,
  stripeInvoiceItemId: 'ii_1QhT8x2eZvKYlo',
  stripeSubscriptionId: 'sub_1PyR2c2eZvKY',
  createdDate: '2027-02-02T13:15:00',
  postedAt: null,
  closedAt: null,
  alertedAt: null,
  actions: ['ADOPT', 'WITHDRAW', 'CANCEL'],
};
/** Outubro de 2026: semanal ainda no preço antigo (os novos valem a partir do mês de 2027-01). */
const POSTED: ExtraChargeRow = {
  ...FAILED,
  id: 'x-2',
  companyName: 'Rota Sul Locações',
  periodMonth: '2026-10-01',
  quantity: 2,
  unitCents: 390,
  amountCents: 780,
  createdDate: '2026-11-02T13:15:00',
  status: 'POSTED',
  reason: 'UNEXPECTED:SocketTimeoutException',
  attempts: 5,
  postedAt: '2026-10-05T12:00:00',
};
const NO_SUB: ExtraChargeRow = {
  ...FAILED,
  id: 'x-3',
  companyName: 'Locadora Horizonte',
  kind: 'FINES_MANUAL_LOOKUP',
  quantity: 3,
  unitCents: 390,
  amountCents: 1170,
  stripeInvoiceItemId: null,
  stripeSubscriptionId: null,
  actions: ['CANCEL'],
};

/** Meio-dia em São Paulo: "cinco minutos atrás" é sempre hoje, seja qual for a hora da execução. */
const NOON = new Date('2027-02-10T15:00:00Z');
const fresh = (): string => new Date(Date.now() - 5 * 60_000).toISOString().replace('Z', '');
const okPoster = (): ExtraChargePoster => ({
  lastRunAt: fresh(),
  lastOk: true,
  lastOkAt: fresh(),
  lastSummary: 'lancados=3 cancelados=0 retirados=0 faturados=2 falhas=0 fila_morta=1 alertas=0',
  stale: false,
  staleReason: null,
});

describe('AdminExtras (Extras de uso)', () => {
  let api: { attention: ReturnType<typeof vi.fn>; resolve: ReturnType<typeof vi.fn> };
  let notify: Record<'success' | 'error' | 'warning' | 'info', ReturnType<typeof vi.fn>>;
  let granted: Set<AdminCapabilityCode>;
  let payload: ExtraChargeAttention;

  beforeEach(() => {
    vi.useFakeTimers({ now: NOON, toFake: ['Date'] });
    TestBed.resetTestingModule();
    payload = { rows: [POSTED, FAILED, NO_SUB], poster: okPoster() };
    api = {
      attention: vi.fn(() => of(payload)),
      resolve: vi.fn(() =>
        of({
          id: 'x-1',
          action: 'WITHDRAW',
          fromStatus: 'FAILED',
          toStatus: 'CANCELED',
          stripeState: 'PENDING',
          stripeInvoiceItemId: 'ii_1QhT8x2eZvKYlo',
          amountCents: 7560,
        }),
      ),
    };
    granted = new Set<AdminCapabilityCode>(['ver', 'plataforma.operar']);
    notify = { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AdminExtrasService, useValue: api },
        { provide: NotificationService, useValue: notify },
        {
          provide: AdminCapabilitiesService,
          useValue: { can: (c: AdminCapabilityCode) => granted.has(c), ensureLoaded: () => of(null) },
        },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  const settle = async (fixture: ComponentFixture<AdminExtras>): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const render = async (): Promise<{ fixture: ComponentFixture<AdminExtras>; el: HTMLElement }> => {
    const fixture = TestBed.createComponent(AdminExtras);
    await settle(fixture);
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };

  const byTest = (root: ParentNode, id: string): HTMLElement | null =>
    root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const squash = (v: string | null | undefined): string => (v ?? '').replace(/\s+/g, ' ').trim();
  const rowEl = (el: HTMLElement, id: string): HTMLElement =>
    el.querySelector<HTMLElement>(`app-extra-row[data-row-id="${id}"]`)!;
  const companies = (el: HTMLElement): string[] =>
    Array.from(el.querySelectorAll('app-extra-row b')).map((b) => squash(b.textContent));

  const expand = async (fixture: ComponentFixture<AdminExtras>, id: string): Promise<HTMLElement> => {
    const row = rowEl(fixture.nativeElement, id);
    byTest(row, 'extra-row-toggle')!.click();
    await settle(fixture);
    return row;
  };

  const actionButtons = (row: HTMLElement): string[] =>
    Array.from(row.querySelectorAll<HTMLElement>('[data-action]')).map((b) => b.dataset['action']!);

  const sheet = (): HTMLElement | null => byTest(document, 'extra-sheet');

  const openAction = async (
    fixture: ComponentFixture<AdminExtras>,
    id: string,
    action: string,
  ): Promise<void> => {
    const row = await expand(fixture, id);
    row.querySelector<HTMLElement>(`[data-action="${action}"]`)!.click();
    await settle(fixture);
  };

  describe('lista', () => {
    it('mostra cada linha com empresa, tipo, período, valor e o chip da situação, na ordem da API', async () => {
      const { el } = await render();
      expect(companies(el)).toEqual(['Rota Sul Locações', 'Clube do Manolo', 'Locadora Horizonte']);
      expect(squash(byTest(el, 'extras-count')?.textContent)).toBe('3 linhas · mais antigas primeiro');
      const manolo = squash(rowEl(el, 'x-1').textContent);
      expect(manolo).toContain('Multas semanal · jan/2027');
      expect(manolo).toContain('R$ 75,60');
      expect(squash(byTest(rowEl(el, 'x-1'), 'extra-row-chip')?.textContent)).toBe('Falhou');
      expect(squash(byTest(rowEl(el, 'x-2'), 'extra-row-chip')?.textContent)).toBe('Sem conferência');
    });

    it('a linha abre os detalhes: motivo, código, quantidade, item e assinatura no Stripe', async () => {
      const { fixture } = await render();
      const row = await expand(fixture, 'x-1');
      expect(byTest(row, 'extra-row-toggle')?.getAttribute('aria-expanded')).toBe('true');
      const text = squash(byTest(row, 'extra-row-panel')?.textContent);
      expect(text).toContain('Desistiu depois de 10 tentativas.');
      expect(text).toContain('MAX_ATTEMPTS:UNEXPECTED:SocketTimeoutException');
      expect(text).toContain('4 × R$ 18,90');
      expect(text).toContain('ii_1QhT8x2eZvKYlo');
      expect(text).toContain('sub_1PyR2c2eZvKY');
      expect(text).toContain('02/02 às 10:15');
      byTest(row, 'extra-row-toggle')!.click();
      await settle(fixture);
      expect(byTest(row, 'extra-row-panel')).toBeNull();
    });

    it('só as ações que a API permite: linha sem assinatura mostra só Cancelar', async () => {
      const { fixture } = await render();
      expect(actionButtons(await expand(fixture, 'x-1'))).toEqual(['ADOPT', 'WITHDRAW', 'CANCEL']);
      expect(actionButtons(await expand(fixture, 'x-3'))).toEqual(['CANCEL']);
    });

    it('sem plataforma.operar a linha abre sem nenhuma ação', async () => {
      granted = new Set<AdminCapabilityCode>(['ver']);
      const { fixture } = await render();
      const row = await expand(fixture, 'x-1');
      expect(actionButtons(row)).toEqual([]);
      expect(byTest(row, 'extra-row-actions')).toBeNull();
    });

    it('erro ao carregar mostra o aviso e Tentar novamente relê', async () => {
      api.attention.mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 500, error: { message: 'Falhou' } })),
      );
      const { fixture, el } = await render();
      expect(byTest(el, 'extras-retry')).not.toBeNull();
      byTest(el, 'extras-retry')!.click();
      await settle(fixture);
      expect(api.attention).toHaveBeenCalledTimes(2);
      expect(companies(el)).toHaveLength(3);
    });
  });

  describe('filtros', () => {
    const openFilters = async (fixture: ComponentFixture<AdminExtras>): Promise<void> => {
      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLButtonElement>('app-filter-button button')!
        .click();
      await settle(fixture);
    };
    const chip = (label: string, groupId: string): HTMLButtonElement =>
      Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          `[aria-labelledby="${groupId}"] button[role="radio"]`,
        ),
      ).find((b) => squash(b.textContent) === label)!;

    it('ficam escondidos até o botão Filtros', async () => {
      const { fixture } = await render();
      expect(document.querySelector('[aria-labelledby="extras-filter-status"]')).toBeNull();
      await openFilters(fixture);
      expect(document.querySelector('[aria-labelledby="extras-filter-status"]')).not.toBeNull();
      expect(document.querySelector('[aria-labelledby="extras-filter-kind"]')).not.toBeNull();
    });

    it('Situação e Tipo filtram na tela, sem nova leitura, e o botão conta os ativos', async () => {
      const { fixture, el } = await render();
      await openFilters(fixture);
      chip('Falhou', 'extras-filter-status').click();
      await settle(fixture);
      chip('Consulta avulsa', 'extras-filter-kind').click();
      await settle(fixture);
      document.querySelector<HTMLButtonElement>('[data-filter-apply]')!.click();
      await new Promise((resolve) => setTimeout(resolve, BOTTOM_SHEET_LEAVE_MS + 20));
      await settle(fixture);
      expect(companies(el)).toEqual(['Locadora Horizonte']);
      expect(squash(byTest(el, 'extras-count')?.textContent)).toBe(
        '1 de 3 linhas · mais antigas primeiro',
      );
      expect(el.querySelector('[data-filter-count]')?.textContent?.trim()).toBe('2');
      expect(api.attention).toHaveBeenCalledTimes(1);
    });

    it('filtro sem resultado mostra o aviso e Limpar filtros volta tudo', async () => {
      payload = { rows: [FAILED], poster: okPoster() };
      const { fixture, el } = await render();
      await openFilters(fixture);
      chip('Sem conferência', 'extras-filter-status').click();
      await settle(fixture);
      document.querySelector<HTMLButtonElement>('[data-filter-apply]')!.click();
      await new Promise((resolve) => setTimeout(resolve, BOTTOM_SHEET_LEAVE_MS + 20));
      await settle(fixture);
      const empty = byTest(el, 'extras-filter-empty')!;
      expect(empty).not.toBeNull();
      empty.querySelector('button')!.click();
      await settle(fixture);
      expect(companies(el)).toEqual(['Clube do Manolo']);
    });
  });

  describe('ações', () => {
    it.each([
      ['ADOPT', 'Adotar o item do Stripe?', 'Adotar'],
      ['WITHDRAW', 'Retirar do Stripe?', 'Retirar do Stripe'],
      ['CANCEL', 'Cancelar esta linha?', 'Cancelar linha'],
    ])('%s abre a folha com o que acontece e só chama a API no confirmar', async (action, title, confirm) => {
      const { fixture } = await render();
      await openAction(fixture, 'x-1', action);
      expect(api.resolve).not.toHaveBeenCalled();
      const panel = sheet()!.closest('[role="dialog"]') ?? document.body;
      expect(squash(panel.textContent)).toContain(title);
      expect(squash(sheet()!.textContent)).toContain('Clube do Manolo');
      expect(squash(sheet()!.textContent)).toContain('R$ 75,60');
      const btn = byTest(document, 'extra-sheet-confirm')!;
      expect(squash(btn.textContent)).toBe(confirm);
      btn.click();
      await settle(fixture);
      expect(api.resolve).toHaveBeenCalledWith('x-1', action);
      // A folha fecha com animação: espera o fim para o timer não cair no próximo teste.
      await new Promise((resolve) => setTimeout(resolve, BOTTOM_SHEET_LEAVE_MS + 20));
    });

    it('sucesso avisa pelo resultado do servidor, fecha a folha e relê a lista', async () => {
      const { fixture } = await render();
      await openAction(fixture, 'x-1', 'WITHDRAW');
      payload = { rows: [POSTED, NO_SUB], poster: okPoster() };
      byTest(document, 'extra-sheet-confirm')!.click();
      await settle(fixture);
      expect(notify.success).toHaveBeenCalledWith('Item retirado do Stripe e linha cancelada.');
      expect(api.attention).toHaveBeenCalledTimes(2);
      await new Promise((resolve) => setTimeout(resolve, BOTTOM_SHEET_LEAVE_MS + 20));
      await settle(fixture);
      expect(sheet()).toBeNull();
      expect(companies(fixture.nativeElement)).toEqual(['Rota Sul Locações', 'Locadora Horizonte']);
    });

    it('confirmar fica travado enquanto o Stripe é relido', async () => {
      const pending = new Subject<never>();
      api.resolve.mockReturnValueOnce(pending);
      const { fixture } = await render();
      await openAction(fixture, 'x-1', 'ADOPT');
      byTest(document, 'extra-sheet-confirm')!.click();
      await settle(fixture);
      const btn = byTest(document, 'extra-sheet-confirm') as HTMLButtonElement;
      expect(btn.disabled).toBe(true);
      expect(squash(btn.textContent)).toBe('Conferindo o Stripe…');
      btn.click();
      expect(api.resolve).toHaveBeenCalledTimes(1);
      pending.complete();
    });

    it.each(['ADOPT', 'WITHDRAW', 'CANCEL'])(
      '409 em %s: a folha mostra o porquê da API e a linha é relida',
      async (action) => {
        const message = 'O item já entrou numa fatura. Use Adotar.';
        api.resolve.mockReturnValueOnce(
          throwError(() => new HttpErrorResponse({ status: 409, error: { message } })),
        );
        const { fixture, el } = await render();
        await openAction(fixture, 'x-1', action);
        const refreshed: ExtraChargeRow = { ...FAILED, status: 'POSTED', actions: ['ADOPT'] };
        payload = { rows: [POSTED, refreshed, NO_SUB], poster: okPoster() };
        byTest(document, 'extra-sheet-confirm')!.click();
        await settle(fixture);
        expect(squash(byTest(document, 'extra-sheet-conflict')?.textContent)).toContain(message);
        expect(byTest(document, 'extra-sheet-confirm')).toBeNull();
        expect(byTest(document, 'extra-sheet-back')).not.toBeNull();
        expect(notify.success).not.toHaveBeenCalled();
        expect(api.attention).toHaveBeenCalledTimes(2);
        expect(squash(byTest(rowEl(el, 'x-1'), 'extra-row-chip')?.textContent)).toBe(
          'Sem conferência',
        );
        expect(actionButtons(rowEl(el, 'x-1'))).toEqual(['ADOPT']);
      },
    );

    it('5xx: o interceptor avisa, a folha fica para tentar de novo e a lista é relida', async () => {
      api.resolve.mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 502, error: { message: 'Stripe fora' } })),
      );
      const { fixture, el } = await render();
      await openAction(fixture, 'x-1', 'WITHDRAW');
      payload = { rows: [POSTED, NO_SUB], poster: okPoster() };
      byTest(document, 'extra-sheet-confirm')!.click();
      await settle(fixture);
      expect(api.attention).toHaveBeenCalledTimes(2);
      expect(byTest(document, 'extra-sheet-conflict')).toBeNull();
      expect((byTest(document, 'extra-sheet-confirm') as HTMLButtonElement).disabled).toBe(false);
      expect(notify.success).not.toHaveBeenCalled();
      expect(companies(el)).toEqual(['Rota Sul Locações', 'Locadora Horizonte']);
    });

    it('409 da retirada que já apagou o item: mostra o aviso da API, sem dizer que nada mudou', async () => {
      const message = 'O item saiu do Stripe, mas a linha mudou no livro durante a conferência; recarregue e confira.';
      api.resolve.mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 409, error: { message } })),
      );
      const { fixture } = await render();
      await openAction(fixture, 'x-1', 'WITHDRAW');
      byTest(document, 'extra-sheet-confirm')!.click();
      await settle(fixture);
      const text = squash(sheet()!.textContent);
      expect(text).toContain(message);
      expect(text).not.toMatch(/nada mud/i);
      expect(api.attention).toHaveBeenCalledTimes(2);
    });

    it('Voltar fecha a folha sem chamar a API', async () => {
      const { fixture } = await render();
      await openAction(fixture, 'x-1', 'CANCEL');
      byTest(document, 'extra-sheet-back')!.click();
      await new Promise((resolve) => setTimeout(resolve, BOTTOM_SHEET_LEAVE_MS + 20));
      await settle(fixture);
      expect(sheet()).toBeNull();
      expect(api.resolve).not.toHaveBeenCalled();
    });
  });

  describe('batimento do lançador', () => {
    it('em dia: chip Em dia, última execução de hoje e as contagens da passada', async () => {
      const { el } = await render();
      const hb = byTest(el, 'extras-heartbeat')!;
      const items = Array.from(hb.querySelectorAll('[data-testid="extras-hb-tally"] li'));
      expect(squash(byTest(hb, 'extras-hb-chip')?.textContent)).toBe('Em dia');
      expect(byTest(hb, 'extras-hb-alert')).toBeNull();
      expect(squash(byTest(hb, 'extras-hb-last-run')?.textContent)).toMatch(/^hoje, \d{2}:\d{2}$/);
      expect(squash(byTest(hb, 'extras-hb-result')?.textContent)).toBe('Sem erro');
      expect(items.map((li) => squash(li.textContent))).toEqual([
        '3 lançados',
        '2 faturados',
        '0 falhas',
        '1 na fila morta',
        '0 alertas',
      ]);
    });

    it('logo depois da meia-noite, a execução de cinco minutos atrás mostra a data de ontem', async () => {
      vi.setSystemTime(new Date('2027-02-10T03:03:00Z'));
      payload = { rows: [FAILED], poster: okPoster() };
      const { el } = await render();
      expect(squash(byTest(el, 'extras-hb-last-run')?.textContent)).toBe('09/02, 23:58');
    });

    it('parado: chip Parado e o motivo no topo', async () => {
      payload = {
        rows: [FAILED],
        poster: { ...okPoster(), stale: true, staleReason: 'NO_RECENT_RUN' },
      };
      const { el } = await render();
      expect(squash(byTest(el, 'extras-hb-chip')?.textContent)).toBe('Parado');
      expect(squash(byTest(el, 'extras-hb-alert')?.textContent)).toContain(
        'Sem execução há mais de 1 hora.',
      );
    });

    it('sem batimento ainda: chip Sem execução', async () => {
      payload = { rows: [], poster: null };
      const { el } = await render();
      expect(squash(byTest(el, 'extras-hb-chip')?.textContent)).toBe('Sem execução');
    });
  });

  describe('vazio', () => {
    it('nada para conferir, e o aviso de envio parado continua', async () => {
      payload = { rows: [], poster: { ...okPoster(), stale: true, staleReason: 'KILL_SWITCH' } };
      const { el } = await render();
      expect(squash(byTest(el, 'extras-empty')?.textContent)).toContain('Nada para conferir');
      expect(byTest(el, 'extras-list')).toBeNull();
      expect(squash(byTest(el, 'extras-hb-alert')?.textContent)).toContain(
        'Desligado na configuração (chave de emergência).',
      );
    });
  });
});
