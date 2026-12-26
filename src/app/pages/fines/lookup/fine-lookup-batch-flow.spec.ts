import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, Subject, defer, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FineLookupCard } from './fine-lookup-card';
import { ApiErrorService } from '../../../services/api-error.service';
import {
  FINES_LOOKUP_BATCH_INVALID,
  FINES_LOOKUP_BATCH_OVER_BUDGET,
  FINES_LOOKUP_BATCH_VEHICLES_BLOCKED,
  FineLookupBatchItem,
  FineLookupBatchService,
  FineLookupBatchStatus,
} from '../../../services/fine-lookup-batch.service';
import {
  BATCH_POLL_MS,
  BATCH_RETRY_BASE_MS,
} from '../../../services/fine-lookup-batch-runner.service';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { ImpersonationService } from '../../../services/impersonation.service';
import { NotificationService } from '../../../services/notification.service';
import { NotificationFeedService } from '../../../services/notification-feed.service';
import { SessionService } from '../../../services/session.service';
import { VehiclesService } from '../../../services/vehicles.service';
import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import type { FineLookupUsage, FineLookupVehicleStatus } from '../../../types/fine-lookup.types';
import { lookupRun, lookupSettings, lookupUsage, vehicleStatus } from './fine-lookup.testing';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

const CARS = [
  { id: 'v-1', plate: 'RTA2C81', model: 'Onix 1.0', yearModel: 2022, sold: false },
  { id: 'v-2', plate: 'SUV4E21', model: 'Kwid 1.0', yearModel: 2023, sold: false },
  { id: 'v-3', plate: 'PXA9B07', model: 'Mobi 1.0', yearModel: 2021, sold: true },
  { id: 'v-4', plate: 'KLM8N90', model: 'Kwid 1.0', yearModel: 2022, sold: false },
  { id: 'v-5', plate: 'QWE4R56', model: 'Argo 1.3', yearModel: 2023, sold: false },
  { id: 'v-6', plate: 'BRA2E19', model: 'Mobi 1.0', yearModel: 2022, sold: false },
];

/** v-1 conferido 02/12, v-5 nunca, v-6 em 10/11: a ordem "há mais tempo" é v-5, v-6, v-1. */
const STATUS: Record<string, FineLookupVehicleStatus> = {
  'v-1': vehicleStatus({ vehicleId: 'v-1', lastRun: lookupRun({ date: '2026-12-02' }) }),
  'v-4': vehicleStatus({
    vehicleId: 'v-4',
    manualLookupsThisMonth: 5,
    canLookupNow: false,
    limitReason: 'VEHICLE',
  }),
  'v-5': vehicleStatus({ vehicleId: 'v-5', lastRun: null }),
  'v-6': vehicleStatus({ vehicleId: 'v-6', lastRun: lookupRun({ date: '2026-11-10' }) }),
};

const item = (vehicleId: string, over: Partial<FineLookupBatchItem> = {}): FineLookupBatchItem => ({
  vehicleId,
  status: 'QUEUED',
  newFines: 0,
  charged: false,
  failureCode: null,
  ...over,
});

type StatusEntry = Partial<FineLookupBatchStatus> & { items: FineLookupBatchItem[] };

/** O corpo do 202 e do GET (`FineLookupBatchDto`), com as contagens tiradas dos itens. */
function body(
  items: FineLookupBatchItem[],
  over: Partial<FineLookupBatchStatus> = {},
): FineLookupBatchStatus {
  const count = (st: FineLookupBatchItem['status']) => items.filter((x) => x.status === st).length;
  return {
    batchId: 'b-1',
    paidBy: 'COMPANY',
    replayed: false,
    finished: count('QUEUED') + count('RUNNING') === 0,
    total: items.length,
    queued: count('QUEUED'),
    running: count('RUNNING'),
    done: count('DONE'),
    failed: count('FAILED'),
    newFines: items.reduce((n, x) => n + x.newFines, 0),
    chargedCents: items.filter((x) => x.charged).length * 390,
    ...over,
    items,
  };
}

/** Canvas "Buscar agora em lote (15/12)", pranchas 39 a 42. */
describe('FineLookupCard — Buscar agora em lote', () => {
  let role: string;
  let settings: () => Observable<FineLookupSettings>;
  let usage: () => Observable<FineLookupUsage>;
  let impersonating: ReturnType<typeof signal<boolean>>;
  let store: Map<string, string>;
  let start: ReturnType<
    typeof vi.fn<(ids: readonly string[]) => Observable<FineLookupBatchStatus>>
  >;
  let startBody: FineLookupBatchStatus | null;
  let statusCalls: number;
  let statusQueue: StatusEntry[];
  let vehicleOverride: (id: string) => Observable<FineLookupVehicleStatus> | undefined;
  let statusFails: boolean;
  let fleetTotal: number;
  let refreshUnread: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    role = 'OWNER';
    settings = () =>
      of({
        ...lookupSettings(),
        vehiclesWithoutRenavam: 1,
        vehicleIdsWithoutRenavam: ['v-2'],
      } as FineLookupSettings);
    usage = () => of(lookupUsage({ manualSpentCents: 1170 }));
    impersonating = signal(false);
    store = new Map();
    startBody = null;
    start = vi.fn((ids: readonly string[]) => of(startBody ?? body(ids.map((id) => item(id)))));
    statusCalls = 0;
    statusQueue = [];
    vehicleOverride = () => undefined;
    statusFails = false;
    fleetTotal = CARS.length;
    refreshUnread = vi.fn(() => of({ count: 0 }));
    TestBed.configureTestingModule({
      imports: [FineLookupCard],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
        },
        {
          provide: FineLookupSettingsService,
          useValue: {
            get: () => settings(),
            update: vi.fn(),
          },
        },
        {
          provide: FineLookupService,
          useValue: {
            usage: () => usage(),
            vehicle: (id: string) =>
              vehicleOverride(id) ?? of(STATUS[id] ?? vehicleStatus({ vehicleId: id })),
          },
        },
        {
          provide: FineLookupBatchService,
          useValue: {
            start: (ids: readonly string[]) => start(ids),
            status: () =>
              defer(() => {
                statusCalls++;
                if (statusFails) return throwError(() => new HttpErrorResponse({ status: 503 }));
                const next = statusQueue.length > 1 ? statusQueue.shift()! : statusQueue[0];
                return of(body(next?.items ?? [], next ?? {}));
              }),
          },
        },
        {
          provide: SessionService,
          useValue: {
            getCompanyRoleFromToken: () => role,
            getItem: (k: string) => store.get(k) ?? null,
            setItem: (k: string, v: string) => store.set(k, v),
            removeItem: (k: string) => store.delete(k),
          },
        },
        { provide: ImpersonationService, useValue: { active: impersonating } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
        { provide: ApiErrorService, useValue: { claim: vi.fn(), messageFor: vi.fn() } },
        { provide: NotificationFeedService, useValue: { refreshUnreadCount: refreshUnread } },
        {
          provide: VehiclesService,
          useValue: {
            list: ({ page = 0 }: { page?: number }) =>
              of({ content: page ? [] : CARS, page, size: 100, total: fleetTotal }),
          },
        },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  const text = (el: Element | null | undefined) =>
    el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  function render() {
    const fixture = TestBed.createComponent(FineLookupCard);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = () => {
      vi.advanceTimersByTime(400);
      fixture.detectChanges();
    };
    const q = <T extends Element = HTMLElement>(s: string) => el.querySelector<T>(s);
    const openPicker = () => {
      q<HTMLButtonElement>('[data-lookup-now]')!.click();
      fixture.detectChanges();
    };
    const check = (id: string) => {
      q<HTMLInputElement>(`#fine-lookup-car-${id}`)!.click();
      fixture.detectChanges();
    };
    const toConfirm = (ids: string[]) => {
      openPicker();
      ids.forEach(check);
      q<HTMLButtonElement>('[data-car-run]')!.click();
      settle();
    };
    return { fixture, el, q, settle, openPicker, check, toConfirm };
  }

  describe('cartão', () => {
    it('"Buscar agora" ao lado de "Editar" para o dono e ao lado de "Ver" para o gerente', () => {
      const labels = () =>
        Array.from(render().el.querySelectorAll('[data-lookup-actions] button')).map((b) =>
          text(b),
        );
      expect(labels()).toEqual(['Editar', 'Buscar agora']);
      role = 'MANAGER';
      expect(labels()).toEqual(['Ver', 'Buscar agora']);
    });

    it('sem o extra no billing, ou sem o uso do mês: sem "Buscar agora"', () => {
      usage = () => of(lookupUsage({ manualAvailable: false }));
      expect(render().q('[data-lookup-now]')).toBeNull();
      usage = () => throwError(() => new Error('500'));
      expect(render().q('[data-lookup-now]')).toBeNull();
    });

    it('o resumo leva o "quando" e a próxima data do servidor', () => {
      settings = () => of(lookupSettings({ dayOfMonth: 5, nextRunDate: '2027-01-05' }));
      expect(text(render().q('[data-lookup-plan]'))).toBe(
        'Mensal, todo dia 5, nos carros alugados no mês · Próxima: 05/01',
      );
    });
  });

  describe('seleção', () => {
    it('lista a frota: sem RENAVAM e 5 buscas apagados com o motivo; vendido fora', () => {
      const { q, el, openPicker } = render();
      openPicker();
      expect(el.textContent).toContain('Buscar agora');
      expect(text(el.querySelector('app-bottom-sheet'))).toMatch(
        /R\$\s3,90 por veículo, na próxima fatura\./,
      );
      const rows = Array.from(el.querySelectorAll('[data-car]')).map((r) =>
        r.getAttribute('data-car'),
      );
      expect(rows).toEqual(['v-1', 'v-2', 'v-4', 'v-5', 'v-6']);
      expect(text(q('[data-car="v-2"] [data-car-reason]'))).toBe('Sem RENAVAM');
      expect(text(q('[data-car="v-4"] [data-car-reason]'))).toBe('Já buscou 5 vezes este mês');
      expect(q<HTMLInputElement>('#fine-lookup-car-v-2')!.disabled).toBe(true);
      expect(q<HTMLInputElement>('#fine-lookup-car-v-4')!.disabled).toBe(true);
      expect(q<HTMLInputElement>('#fine-lookup-car-v-1')!.disabled).toBe(false);
      expect(q<HTMLInputElement>('[data-car-search]')!.className).toContain('text-base');
    });

    it('marca e desmarca; o botão fixo diz "Continuar com N carros" (o preço vem na confirmação)', () => {
      const { q, check, openPicker } = render();
      openPicker();
      const run = q<HTMLButtonElement>('[data-car-run]')!;
      expect(text(run)).toBe('Escolha um carro');
      expect(run.disabled).toBe(true);
      expect(run.className).toContain('bg-emerald-700');
      check('v-1');
      expect(text(run)).toBe('Continuar com 1 carro');
      check('v-5');
      expect(text(run)).toBe('Continuar com 2 carros');
      expect(text(q('[data-car-count]'))).toBe('2 de 3');
      check('v-1');
      expect(text(q('[data-car-count]'))).toBe('1 de 3');
      // Apagado não marca.
      check('v-4');
      expect(text(q('[data-car-count]'))).toBe('1 de 3');
    });

    it('"Selecionar todos" marca só os escolhíveis e a contagem acompanha; de novo, desmarca', () => {
      const { q, fixture, openPicker } = render();
      openPicker();
      const all = q<HTMLInputElement>('[data-car-all]')!;
      all.click();
      fixture.detectChanges();
      expect(text(q('[data-car-count]'))).toBe('3 de 3');
      expect(all.checked).toBe(true);
      expect(text(q('[data-car-run]'))).toBe('Continuar com 3 carros');
      all.click();
      fixture.detectChanges();
      expect(text(q('[data-car-count]'))).toBe('0 de 3');
    });

    it('"Selecionar todos" com carros em verificação: avisa e os inclui quando voltam', () => {
      const pending = new Subject<FineLookupVehicleStatus>();
      vehicleOverride = (id) => (id === 'v-6' ? pending : undefined);
      const { q, fixture, openPicker } = render();
      openPicker();
      expect(text(q('[data-car-checking]'))).toBe('Verificando 1 carro…');
      q<HTMLInputElement>('[data-car-all]')!.click();
      fixture.detectChanges();
      expect(text(q('[data-car-count]'))).toBe('2 de 2');
      pending.next(STATUS['v-6']);
      pending.complete();
      fixture.detectChanges();
      expect(q('[data-car-checking]')).toBeNull();
      expect(text(q('[data-car-count]'))).toBe('3 de 3');
      expect(q<HTMLInputElement>('#fine-lookup-car-v-6')!.checked).toBe(true);
    });

    it('frota maior que a página: uma linha diz que a lista foi cortada', () => {
      fleetTotal = 620;
      const { q, openPicker } = render();
      openPicker();
      expect(text(q('[data-car-truncated]'))).toBe('Mostrando os primeiros 6 de 620 carros.');
      fleetTotal = CARS.length;
      const again = render();
      again.openPicker();
      expect(again.q('[data-car-truncated]')).toBeNull();
    });

    it('a busca por placa ou modelo filtra a lista', () => {
      const { q, el, fixture, openPicker } = render();
      openPicker();
      const search = q<HTMLInputElement>('[data-car-search]')!;
      search.value = 'kwid';
      search.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(
        Array.from(el.querySelectorAll('[data-car]')).map((r) => r.getAttribute('data-car')),
      ).toEqual(['v-2', 'v-4']);
      search.value = 'zzz';
      search.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(text(q('[data-car-empty]'))).toBe('Nenhum carro com esse nome ou placa.');
    });

    it('carro que não pôde ser verificado: apagado com "Tentar de novo", que libera', () => {
      let fail = true;
      vehicleOverride = (id) =>
        id === 'v-1' && fail ? throwError(() => new Error('500')) : undefined;
      const { q, fixture, openPicker } = render();
      openPicker();
      expect(text(q('[data-car="v-1"] [data-car-reason]'))).toBe('Não foi possível verificar');
      expect(q<HTMLInputElement>('#fine-lookup-car-v-1')!.disabled).toBe(true);
      fail = false;
      q<HTMLButtonElement>('[data-car="v-1"] [data-car-retry]')!.click();
      fixture.detectChanges();
      expect(q<HTMLInputElement>('#fine-lookup-car-v-1')!.disabled).toBe(false);
      expect(q('[data-car="v-1"] [data-car-retry]')).toBeNull();
    });
  });

  describe('um modal só, três passos (canvas 15/12, MultRedBuscarAgora)', () => {
    it('escolher, confirmar e acompanhar trocam dentro da mesma folha', () => {
      startBody = body([item('v-1', { status: 'RUNNING' })]);
      const { q, el, settle, openPicker, check } = render();
      document.body.appendChild(el); // o foco só anda em nó que está no documento
      openPicker();
      const sheets = () => el.querySelectorAll('[data-testid="bottom-sheet"]');
      expect(sheets().length).toBe(1);
      const dialog = sheets()[0];
      expect(text(q('[data-now-step-label]'))).toBe('Passo 1 de 3');
      expect(el.textContent).toContain('Buscar multas agora');
      check('v-1');
      q<HTMLButtonElement>('[data-car-run]')!.click();
      // Sem esperar a animação de fechar: o passo troca na hora, na mesma folha.
      (TestBed.inject(ApplicationRef) as ApplicationRef).tick();
      expect(sheets().length).toBe(1);
      expect(sheets()[0]).toBe(dialog);
      expect(text(q('[data-now-step-label]'))).toBe('Passo 2 de 3');
      expect(q('[data-car-list]')).toBeNull();
      // O passo 1 saiu da tela: o foco vai para o painel do passo 2, não para o body.
      expect(document.activeElement).toBe(q('[data-lookup-step="confirm"]'));
      q<HTMLButtonElement>('[data-batch-run]')!.click();
      (TestBed.inject(ApplicationRef) as ApplicationRef).tick();
      expect(sheets()[0]).toBe(dialog);
      expect(text(q('[data-now-step-label]'))).toBe('Passo 3 de 3');
      expect(q('[data-batch-progress]')).not.toBeNull();
      expect(q('[data-batch-later]')).not.toBeNull();
      expect(document.activeElement).toBe(q('[data-lookup-step="progress"]'));
      settle();
      el.remove();
    });

    it('"Voltar e mudar os carros" volta à escolha com os mesmos carros marcados', () => {
      const { q, fixture, toConfirm } = render();
      toConfirm(['v-1', 'v-5']);
      q<HTMLButtonElement>('[data-batch-back]')!.click();
      fixture.detectChanges();
      expect(text(q('[data-now-step-label]'))).toBe('Passo 1 de 3');
      expect(q<HTMLInputElement>('#fine-lookup-car-v-1')!.checked).toBe(true);
      expect(q<HTMLInputElement>('#fine-lookup-car-v-5')!.checked).toBe(true);
      expect(text(q('[data-car-count]'))).toBe('2 de 3');
    });
  });

  describe('confirmação', () => {
    it('cabe: título, total grande, uma linha, os carros, Buscar e "Voltar e mudar os carros"', () => {
      const { q, el, settle, toConfirm } = render();
      toConfirm(['v-1', 'v-5']);
      expect(q('[data-batch-confirm]')!.getAttribute('data-batch-mode')).toBe('ok');
      expect(el.textContent).toContain('Buscar multas de 2 carros?');
      expect(text(q('[data-batch-total]'))).toMatch(/^R\$\s7,80$/);
      expect(text(q('[data-batch-breakdown]'))).toMatch(/^R\$\s3,90 por veículo × 2 veículos = R\$\s7,80$/);
      // 50,00 - 11,70 - 7,80
      expect(text(q('[data-batch-line]'))).toMatch(/^Sobra R\$\s30,50 do seu limite este mês$/);
      expect(text(q('[data-batch-cancel]'))).toBe('Voltar e mudar os carros');
      const cars = Array.from(el.querySelectorAll('[data-batch-car]')).map((li) => li.getAttribute('data-batch-car'));
      expect(cars).toEqual(['v-1', 'v-5']);
      expect(text(q('[data-batch-car="v-1"]'))).toMatch(/R\$\s3,90 por veículo$/);
      // Canvas 15/12: o botão que confirma a busca é verde, como o "Buscar agora" do cartão.
      expect(q('[data-batch-run]')!.className).toContain('bg-emerald-700');
      expect(q('[data-batch-run]')!.className).not.toContain('bg-primary');
      q<HTMLButtonElement>('[data-batch-run]')!.click();
      expect(start).toHaveBeenCalledWith(['v-1', 'v-5']);
      settle();
      expect(q('[data-batch-progress]')).not.toBeNull();
    });

    it('passa: "Buscar só N" com os carros há mais tempo sem conferência', () => {
      // Sobram R$ 9,00: cabem 2 dos 3.
      usage = () => of(lookupUsage({ manualSpentCents: 4100 }));
      const { q, toConfirm } = render();
      toConfirm(['v-1', 'v-5', 'v-6']);
      expect(q('[data-batch-confirm]')!.getAttribute('data-batch-mode')).toBe('over');
      expect(text(q('[data-batch-line]'))).toBe('O limite deste mês só cobre 2 destes 3 carros');
      const run = q<HTMLButtonElement>('[data-batch-run]')!;
      expect(text(run)).toBe('Buscar só 2');
      run.click();
      expect(start).toHaveBeenCalledWith(['v-5', 'v-6']);
    });

    it('nenhum cabe: Buscar desligado e "Aumentar o limite" para o dono', () => {
      usage = () => of(lookupUsage({ manualSpentCents: 4800 }));
      const { q, toConfirm } = render();
      toConfirm(['v-1']);
      expect(q('[data-batch-confirm]')!.getAttribute('data-batch-mode')).toBe('zero');
      expect(text(q('[data-batch-line]'))).toMatch(
        /^Sobra R\$\s2,00 do limite: não cabe nenhuma busca$/,
      );
      expect(q<HTMLButtonElement>('[data-batch-run]')!.disabled).toBe(true);
      expect(q('[data-batch-raise]')).not.toBeNull();
    });

    it('limite acabou, dono: Fechar e "Aumentar o limite", que abre "Configurar" no limite', () => {
      usage = () => of(lookupUsage({ manualSpentCents: 5000 }));
      const { q, el, settle, toConfirm } = render();
      toConfirm(['v-1']);
      expect(q('[data-batch-confirm]')!.getAttribute('data-batch-mode')).toBe('hit');
      expect(text(q('[data-batch-line]'))).toMatch(
        /^Você já usou os R\$\s50,00 do limite deste mês$/,
      );
      expect(q('[data-batch-run]')).toBeNull();
      q<HTMLButtonElement>('button[data-batch-raise]')!.click();
      settle();
      expect(el.querySelector('app-fine-lookup-sheet')).not.toBeNull();
    });

    it('limite acabou, gerente: só Fechar, sem "Aumentar o limite"', () => {
      role = 'MANAGER';
      usage = () => of(lookupUsage({ manualSpentCents: 5000 }));
      const { q, toConfirm } = render();
      toConfirm(['v-1']);
      expect(text(q('[data-batch-line]'))).toBe(
        'O limite deste mês acabou. Só o dono pode aumentar',
      );
      expect(q('[data-batch-raise]')).toBeNull();
      expect(text(q('[data-batch-close]'))).toBe('Fechar');
    });

    it('400 de lote acima do limite: o "fits" do servidor vira "Buscar só N"', () => {
      start.mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: { code: FINES_LOOKUP_BATCH_OVER_BUDGET, fits: 1 },
            }),
        ),
      );
      const { q, fixture, toConfirm } = render();
      toConfirm(['v-1', 'v-6']);
      q<HTMLButtonElement>('[data-batch-run]')!.click();
      fixture.detectChanges();
      expect(q('[data-batch-confirm]')!.getAttribute('data-batch-mode')).toBe('over');
      const run = q<HTMLButtonElement>('[data-batch-run]')!;
      expect(text(run)).toBe('Buscar só 1');
      run.click();
      expect(start).toHaveBeenLastCalledWith(['v-6']);
    });
  });

  describe('recusas do servidor', () => {
    it('carros recusados voltam apagados com o motivo; o resto fica marcado para tentar de novo', () => {
      start.mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: {
                code: FINES_LOOKUP_BATCH_VEHICLES_BLOCKED,
                requested: 2,
                vehicles: [{ vehicleId: 'v-1', code: 'FINES_MANUAL_VEHICLE_LIMIT' }],
              },
            }),
        ),
      );
      const { q, settle, toConfirm } = render();
      toConfirm(['v-1', 'v-5']);
      q<HTMLButtonElement>('[data-batch-run]')!.click();
      settle();
      expect(q('[data-batch-confirm]')).toBeNull();
      expect(q('[data-car="v-1"]')!.getAttribute('data-car-kind')).toBe('blocked');
      expect(text(q('[data-car="v-1"] [data-car-reason]'))).toBe('Já buscou 5 vezes este mês');
      expect(q<HTMLInputElement>('#fine-lookup-car-v-1')!.disabled).toBe(true);
      expect(q<HTMLInputElement>('#fine-lookup-car-v-5')!.checked).toBe(true);
      expect(text(q('[data-car-count]'))).toBe('1 de 2');
      q<HTMLButtonElement>('[data-car-run]')!.click();
      settle();
      q<HTMLButtonElement>('[data-batch-run]')!.click();
      expect(start).toHaveBeenLastCalledWith(['v-5']);
    });

    it('recusa assíncrona: a confirmação fecha e a escolha volta', () => {
      const reply = new Subject<FineLookupBatchStatus>();
      start.mockReturnValueOnce(reply);
      const { q, fixture, settle, toConfirm } = render();
      toConfirm(['v-1', 'v-5']);
      q<HTMLButtonElement>('[data-batch-run]')!.click();
      fixture.detectChanges();
      reply.error(
        new HttpErrorResponse({
          status: 400,
          error: {
            code: FINES_LOOKUP_BATCH_VEHICLES_BLOCKED,
            requested: 2,
            vehicles: [{ vehicleId: 'v-1', code: 'FINES_MANUAL_VEHICLE_LIMIT' }],
          },
        }),
      );
      settle();
      expect(q('[data-batch-confirm]')).toBeNull();
      expect(q('[data-car="v-1"]')!.getAttribute('data-car-kind')).toBe('blocked');
    });

    it('carro buscado há pouco (FINES_LOOKUP_RECENT) volta apagado com "Buscado há pouco"', () => {
      start.mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: {
                code: FINES_LOOKUP_BATCH_VEHICLES_BLOCKED,
                requested: 2,
                vehicles: [{ vehicleId: 'v-6', code: 'FINES_LOOKUP_RECENT' }],
              },
            }),
        ),
      );
      const { q, settle, toConfirm } = render();
      toConfirm(['v-5', 'v-6']);
      q<HTMLButtonElement>('[data-batch-run]')!.click();
      settle();
      expect(text(q('[data-car="v-6"] [data-car-reason]'))).toBe('Buscado há pouco');
      expect(q<HTMLInputElement>('#fine-lookup-car-v-6')!.disabled).toBe(true);
      expect(q<HTMLInputElement>('#fine-lookup-car-v-5')!.checked).toBe(true);
    });

    for (const [code, line] of [
      ['FINES_PLATFORM_MONTH_LIMIT', 'A plataforma atingiu o limite de buscas do mês'],
      ['FINES_PLATFORM_SESSION_LIMIT', 'Limite desta sessão de suporte'],
    ] as const) {
      it(`"Ver como", ${code}: uma linha e "Buscar só N" com os mais antigos; sem vaga, desligado`, () => {
        impersonating.set(true);
        start.mockReturnValueOnce(
          throwError(
            () => new HttpErrorResponse({ status: 400, error: { code, fits: 1, requested: 2 } }),
          ),
        );
        const { q, fixture, toConfirm } = render();
        toConfirm(['v-1', 'v-6']);
        q<HTMLButtonElement>('[data-batch-run]')!.click();
        fixture.detectChanges();
        expect(q('[data-batch-confirm]')!.getAttribute('data-batch-mode')).toBe('platform');
        expect(text(q('[data-batch-line]'))).toBe(line);
        const run = q<HTMLButtonElement>('[data-batch-run]')!;
        expect(text(run)).toBe('Buscar só 1');
        start.mockReturnValueOnce(
          throwError(
            () => new HttpErrorResponse({ status: 400, error: { code, fits: 0, requested: 1 } }),
          ),
        );
        run.click();
        expect(start).toHaveBeenLastCalledWith(['v-6']);
        fixture.detectChanges();
        expect(q<HTMLButtonElement>('[data-batch-run]')!.disabled).toBe(true);
      });
    }

    it('pedido inválido: erro genérico na confirmação', () => {
      start.mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: { code: FINES_LOOKUP_BATCH_INVALID, requested: 1 },
            }),
        ),
      );
      const { q, fixture, toConfirm } = render();
      toConfirm(['v-1']);
      q<HTMLButtonElement>('[data-batch-run]')!.click();
      fixture.detectChanges();
      expect(text(q('[data-batch-error]'))).toBe(
        'Não foi possível buscar agora. Tente de novo mais tarde.',
      );
    });
  });

  describe('progresso', () => {
    it('resposta assíncrona: a confirmação fecha e a folha de progresso abre', () => {
      // A folha estava com `busy` verdadeiro na última detecção: o 202 que chega depois não
      // pode ficar preso nele (bug de produção 15/12).
      const reply = new Subject<FineLookupBatchStatus>();
      start.mockReturnValueOnce(reply);
      const { q, el, fixture, settle, toConfirm } = render();
      toConfirm(['v-1', 'v-5']);
      q<HTMLButtonElement>('[data-batch-run]')!.click();
      fixture.detectChanges();
      expect(q<HTMLButtonElement>('[data-batch-run]')!.disabled).toBe(true);
      reply.next(body([item('v-1', { status: 'RUNNING' }), item('v-5')]));
      reply.complete();
      settle();
      expect(q('[data-batch-confirm]')).toBeNull();
      expect(el.textContent).toContain('Buscando 2 carros');
    });

    it('carro a carro; para de ler quando todos terminam; fechar e reabrir mostra o lote', () => {
      statusQueue = [
        { items: [item('v-1', { status: 'RUNNING' }), item('v-5'), item('v-6')] },
        {
          items: [
            item('v-1', { status: 'DONE', newFines: 2, charged: true }),
            item('v-5', { status: 'FAILED' }),
            item('v-6', { status: 'RUNNING' }),
          ],
        },
        {
          items: [
            item('v-1', { status: 'DONE', newFines: 2, charged: true }),
            item('v-5', { status: 'FAILED' }),
            item('v-6', { status: 'DONE', charged: true }),
          ],
        },
      ];
      startBody = body(statusQueue.shift()!.items);
      const { q, el, fixture, settle, toConfirm } = render();
      const searched = vi.fn();
      fixture.componentInstance.searched.subscribe(searched);
      toConfirm(['v-1', 'v-5', 'v-6']);
      q<HTMLButtonElement>('[data-batch-run]')!.click();
      settle();
      const chips = () =>
        Array.from(el.querySelectorAll('[data-batch-row]')).map((r) =>
          text(r.querySelector('[data-batch-chip]')),
        );
      expect(el.textContent).toContain('Buscando 3 carros');
      expect(chips()).toEqual(['Buscando', 'Na fila', 'Na fila']);
      expect(text(q('[data-batch-sub]'))).toBe('0 de 3 prontos. Pode fechar: a busca continua.');

      // Fecha com o lote em voo: a linha do cartão segue o lote.
      q<HTMLButtonElement>('[data-batch-continue]')!.click();
      settle();
      expect(q('[data-batch-progress]')).toBeNull();
      vi.advanceTimersByTime(BATCH_POLL_MS - 400);
      fixture.detectChanges();
      expect(text(q('[data-lookup-batch]'))).toBe('Buscando 3 carros: 2 de 3 prontos · Ver');

      // Reabre pela linha.
      q<HTMLButtonElement>('[data-lookup-batch]')!.click();
      fixture.detectChanges();
      expect(chips()).toEqual(['2 multas novas', 'Não cobrado', 'Buscando']);
      expect(text(q('[data-batch-row="v-5"]'))).toContain('O sistema não respondeu');

      vi.advanceTimersByTime(BATCH_POLL_MS);
      fixture.detectChanges();
      expect(el.textContent).toContain('Busca concluída');
      expect(chips()).toEqual(['2 multas novas', 'Não cobrado', 'Nada novo']);
      expect(text(q('[data-batch-sub]'))).toBe('2 multas novas em 3 carros.');
      expect(text(q('[data-batch-charged]'))).toMatch(
        /^Cobrado R\$\s7,80 na próxima fatura\. Sem resposta não cobra\.$/,
      );
      expect(searched).toHaveBeenCalledTimes(1);
      // O fim do lote avisa pelo sino (sem toast): relê o contador na hora, sem esperar o poll.
      expect(refreshUnread).toHaveBeenCalled();

      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      q<HTMLButtonElement>('[data-batch-see]')!.click();
      settle();
      expect(navigate).toHaveBeenCalledWith(['/multas']);
      expect(q('[data-batch-progress]')).toBeNull();

      const calls = statusCalls;
      vi.advanceTimersByTime(BATCH_POLL_MS * 4);
      expect(statusCalls).toBe(calls);
    });

    it('leitura que falha: "Não foi possível atualizar" com "Tentar de novo"; "Buscar agora" abre escolha nova', () => {
      statusFails = true;
      const { q, fixture, settle, toConfirm } = render();
      toConfirm(['v-1']);
      q<HTMLButtonElement>('[data-batch-run]')!.click();
      settle();
      vi.advanceTimersByTime(BATCH_POLL_MS + BATCH_RETRY_BASE_MS * 7);
      fixture.detectChanges();
      expect(text(q('[data-batch-sub]'))).toBe('Não foi possível atualizar · 0 de 1 prontos.');
      expect(q('[data-batch-continue]')).toBeNull();

      statusFails = false;
      statusQueue = [{ items: [item('v-1', { status: 'DONE' })] }];
      q<HTMLButtonElement>('[data-batch-retry]')!.click();
      vi.advanceTimersByTime(0);
      fixture.detectChanges();
      expect(text(q('[data-batch-sub]'))).toBe('Nenhuma multa nova em 1 carro.');

      // De novo com erro: fechar e "Buscar agora" abre a escolha, não o lote travado.
      statusFails = true;
      q<HTMLButtonElement>('[data-batch-close]')!.click();
      settle();
      toConfirm(['v-1']);
      q<HTMLButtonElement>('[data-batch-run]')!.click();
      settle();
      vi.advanceTimersByTime(BATCH_POLL_MS + BATCH_RETRY_BASE_MS * 7);
      fixture.detectChanges();
      q<HTMLButtonElement>('[data-batch-close]')!.click();
      settle();
      q<HTMLButtonElement>('[data-lookup-now]')!.click();
      fixture.detectChanges();
      expect(q('[data-car-list]')).not.toBeNull();
      expect(q('[data-batch-progress]')).toBeNull();
    });

    it('lote terminado e fechado: some do cartão e da sessão', () => {
      startBody = body([item('v-1', { status: 'DONE' })]);
      const { q, settle, toConfirm } = render();
      toConfirm(['v-1']);
      q<HTMLButtonElement>('[data-batch-run]')!.click();
      settle();
      expect(store.has('fineLookupBatch')).toBe(true);
      q<HTMLButtonElement>('[data-batch-close]')!.click();
      settle();
      expect(q('[data-lookup-batch]')).toBeNull();
      expect(store.has('fineLookupBatch')).toBe(false);
    });

    it('com um lote em andamento, "Buscar agora" mostra o lote em vez de abrir outro', () => {
      statusQueue = [{ items: [item('v-1', { status: 'RUNNING' })] }];
      const { q, settle, fixture, toConfirm } = render();
      toConfirm(['v-1']);
      q<HTMLButtonElement>('[data-batch-run]')!.click();
      settle();
      q<HTMLButtonElement>('[data-batch-continue]')!.click();
      settle();
      q<HTMLButtonElement>('[data-lookup-now]')!.click();
      fixture.detectChanges();
      expect(q('[data-batch-progress]')).not.toBeNull();
      expect(q('[data-car-list]')).toBeNull();
    });
  });

  describe('"Ver como" do admin', () => {
    it('pago pela plataforma: a linha diz, e Buscar fica ligado mesmo com o limite esgotado', () => {
      impersonating.set(true);
      usage = () => of(lookupUsage({ manualSpentCents: 5000 }));
      startBody = body([item('v-1', { status: 'DONE' })], { paidBy: 'PLATFORM' });
      const { q, el, settle, openPicker, check } = render();
      openPicker();
      // Sem o limite de 5 por carro: o v-4 fica escolhível; sem RENAVAM continua apagado.
      expect(q<HTMLInputElement>('#fine-lookup-car-v-4')!.disabled).toBe(false);
      expect(q<HTMLInputElement>('#fine-lookup-car-v-2')!.disabled).toBe(true);
      expect(text(el.querySelector('app-bottom-sheet'))).toContain(
        'Pago pela plataforma, não pela locadora.',
      );
      check('v-1');
      q<HTMLButtonElement>('[data-car-run]')!.click();
      settle();
      expect(q('[data-batch-confirm]')!.getAttribute('data-batch-mode')).toBe('admin');
      expect(text(q('[data-batch-line]'))).toBe(
        'Pago pela plataforma · não usa o limite da locadora',
      );
      const run = q<HTMLButtonElement>('[data-batch-run]')!;
      expect(run.disabled).toBe(false);
      run.click();
      expect(start).toHaveBeenCalledWith(['v-1']);
      settle();
      expect(text(q('[data-batch-charged]'))).toBe(
        'Pago pela plataforma: entra nos custos do admin.',
      );
    });
  });
});
