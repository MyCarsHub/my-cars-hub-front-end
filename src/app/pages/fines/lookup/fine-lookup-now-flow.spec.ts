import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FineLookupCard } from './fine-lookup-card';
import { ApiErrorService } from '../../../services/api-error.service';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { NotificationService } from '../../../services/notification.service';
import { SessionService } from '../../../services/session.service';
import { VehiclesService } from '../../../services/vehicles.service';
import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import type {
  FineLookupUsage,
  FineLookupVehicleStatus,
  FineManualLookupResult,
} from '../../../types/fine-lookup.types';
import { lookupRun, lookupSettings, lookupUsage, vehicleStatus } from './fine-lookup.testing';

const CARS = [
  { id: 'v-1', plate: 'RTA2C81', model: 'Onix 1.0', yearModel: 2022, sold: false },
  { id: 'v-2', plate: 'SUV4E21', model: 'Kwid 1.0', yearModel: 2023, sold: false },
  { id: 'v-3', plate: 'PXA9B07', model: 'Mobi 1.0', yearModel: 2021, sold: true },
  { id: 'v-4', plate: 'KLM8N90', model: 'Kwid 1.0', yearModel: 2022, sold: false },
  { id: 'v-5', plate: 'QWE4R56', model: 'Argo 1.3', yearModel: 2023, sold: false },
];

const STATUS: Record<string, FineLookupVehicleStatus> = {
  'v-1': vehicleStatus({ vehicleId: 'v-1' }),
  'v-4': vehicleStatus({
    vehicleId: 'v-4',
    manualLookupsThisMonth: 5,
    canLookupNow: false,
    blockedReason: 'FINES_MANUAL_VEHICLE_LIMIT',
    limitReason: 'VEHICLE',
    limitAvailableOn: '2027-01-01',
  }),
  'v-5': vehicleStatus({ vehicleId: 'v-5', queryable: false, lastRun: null }),
};

/** Canvas "Frequência e Buscar agora (14/12)", pranchas 30 a 38: o "Buscar agora" da frota. */
describe('FineLookupCard — Buscar agora', () => {
  let role: string;
  let settings: () => Observable<FineLookupSettings>;
  let usage: () => Observable<FineLookupUsage>;
  let usageCalls: number;
  let lookupNow: ReturnType<typeof vi.fn<(id: string) => Observable<FineManualLookupResult>>>;
  let vehicleCalls: string[];
  /** Troca a resposta do GET de um carro; `undefined` = a tabela `STATUS`. */
  let vehicleOverride: (id: string) => Observable<FineLookupVehicleStatus> | undefined;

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
    usage = () => of(lookupUsage());
    usageCalls = 0;
    lookupNow = vi.fn();
    vehicleCalls = [];
    vehicleOverride = () => undefined;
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
          useValue: { get: () => settings(), update: vi.fn() },
        },
        {
          provide: FineLookupService,
          useValue: {
            usage: () => (usageCalls++, usage()),
            vehicle: (id: string) => (
              vehicleCalls.push(id),
              vehicleOverride(id) ?? of(STATUS[id] ?? vehicleStatus({ vehicleId: id }))
            ),
            lookupNow: (id: string) => lookupNow(id),
          },
        },
        { provide: SessionService, useValue: { getCompanyRoleFromToken: () => role } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
        { provide: ApiErrorService, useValue: { claim: vi.fn(), messageFor: vi.fn() } },
        {
          provide: VehiclesService,
          useValue: { list: () => of({ content: CARS, page: 0, size: 500, total: CARS.length }) },
        },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim();

  function render() {
    const fixture = TestBed.createComponent(FineLookupCard);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = () => {
      vi.advanceTimersByTime(400);
      fixture.detectChanges();
    };
    const openPicker = () => {
      el.querySelector<HTMLButtonElement>('[data-lookup-now]')!.click();
      fixture.detectChanges();
    };
    const pick = (id = 'v-1') => {
      openPicker();
      el.querySelector<HTMLButtonElement>(`[data-car="${id}"]`)!.click();
      settle();
    };
    return { fixture, el, settle, openPicker, pick };
  }

  it('"Buscar agora" ao lado de "Editar" para o dono e ao lado de "Ver" para o gerente', () => {
    expect(
      Array.from(render().el.querySelectorAll('[data-lookup-actions] button')).map((b) => text(b)),
    ).toEqual(['Buscar agora', 'Editar']);
    role = 'MANAGER';
    expect(
      Array.from(render().el.querySelectorAll('[data-lookup-actions] button')).map((b) => text(b)),
    ).toEqual(['Buscar agora', 'Ver']);
  });

  it('sem o extra no billing, ou sem o uso do mês: sem "Buscar agora"', () => {
    usage = () => of(lookupUsage({ manualAvailable: false }));
    expect(render().el.querySelector('[data-lookup-now]')).toBeNull();
    usage = () => throwError(() => new Error('500'));
    expect(render().el.querySelector('[data-lookup-now]')).toBeNull();
  });

  it('"qual carro?": só carros com RENAVAM; o carro que usou as 5 buscas fica apagado com a data', () => {
    const { el, openPicker } = render();
    openPicker();
    expect(el.textContent).toContain('Buscar agora: qual carro?');
    expect(el.textContent).toMatch(
      /Só carros com RENAVAM\. Cada busca custa R\$\s2,90 e entra na próxima fatura\./,
    );
    // v-2 sem RENAVAM (ids do backend), v-3 vendido, v-5 não consultável pelo GET do carro.
    expect(vehicleCalls).toEqual(['v-1', 'v-4', 'v-5']);
    const buttons = Array.from(el.querySelectorAll('[data-car]')).map((b) =>
      b.getAttribute('data-car'),
    );
    expect(buttons).toEqual(['v-1']);
    const first = el.querySelector('[data-car="v-1"]')!;
    expect(text(first.querySelector('.t b'))).toBe('Onix 1.0 · 2022');
    expect(text(first.querySelector('.t small'))).toBe('Placa RTA2C81. Última conferência: 02/12');
    const off = el.querySelector('[data-car-off="v-4"]')!;
    expect(off.tagName).toBe('DIV');
    expect(text(off)).toContain('5 de 5 buscas deste carro no mês · Volta em 01/01');
    expect(
      el.querySelector(
        '[data-car-off="v-5"], [data-car="v-5"], [data-car="v-2"], [data-car="v-3"]',
      ),
    ).toBeNull();
    expect(text(el.querySelector('[data-car-renavam]'))).toBe(
      '1 carro sem RENAVAM não aparece aqui: completar',
    );
    expect(el.querySelector<HTMLInputElement>('[data-car-search]')?.className).toContain(
      'text-base',
    );
  });

  it('a busca por placa ou modelo filtra a lista', () => {
    const { fixture, el, openPicker } = render();
    openPicker();
    const search = el.querySelector<HTMLInputElement>('[data-car-search]')!;
    search.value = 'kwid';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el.querySelector('[data-car="v-1"]')).toBeNull();
    expect(el.querySelector('[data-car-off="v-4"]')).not.toBeNull();
    search.value = 'zzz';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(text(el.querySelector('[data-car-empty]'))).toBe(
      'Nenhum carro com essa placa ou modelo.',
    );
  });

  it('normal: diz que gasta do limite, quanto ainda cabe, e "Cancelar" / "Buscar por R$ 2,90"', () => {
    const { el, pick } = render();
    pick();
    expect(el.textContent).toContain('Buscar multas do RTA2C81 agora?');
    expect(text(el.querySelector('[data-now-lead]'))).toMatch(
      /^Esta busca custa R\$\s2,90 e entra na sua próxima fatura\. Você ainda pode gastar R\$\s41,30 de R\$\s50,00 este mês\.$/,
    );
    expect(text(el.querySelector('[data-now-budget]'))).toMatch(
      /^Buscar agora em dezembro\s*R\$\s8,70 de R\$\s50,00$/,
    );
    expect(el.querySelector('[data-now-limit-chip]')).toBeNull();
    const run = el.querySelector<HTMLButtonElement>('[data-now-run]')!;
    expect(text(run)).toMatch(/^Buscar por R\$\s2,90$/);
    expect(run.disabled).toBe(false);
  });

  it('passaria do limite: chip, quanto sobra, "volta em", "Aumentar o limite" e "Buscar" desligado', () => {
    usage = () => of(lookupUsage({ manualSpentCents: 4930 }));
    const { el, pick } = render();
    pick();
    // Ainda sobra dinheiro: não diz "Limite atingido" (revisão a frio).
    expect(el.textContent).toContain('Esta busca passa do seu limite');
    expect(el.textContent).not.toContain('Limite atingido');
    expect(el.textContent).not.toContain('O limite do Buscar agora acabou');
    expect(text(el.querySelector('[data-now-limit-chip]'))).toBe('Limite quase no fim');
    expect(text(el.querySelector('[data-now-limit]'))).toMatch(
      /^Esta busca custa R\$\s2,90, e só sobram R\$\s0,70 dos R\$\s50,00 de dezembro\. O limite volta em 01\/01\.$/,
    );
    expect(el.textContent).toContain('A busca automática continua no dia marcado, sem custo.');
    expect(el.querySelector<HTMLButtonElement>('[data-now-run]')?.disabled).toBe(true);
    expect(el.querySelector('[data-now-raise]')).not.toBeNull();
  });

  it('limite atingido: "Você já usou" o limite do mês; "Aumentar o limite" abre a frequência com Avançado', () => {
    usage = () => of(lookupUsage({ manualSpentCents: 2900, manualCapCents: 2900 }));
    const { el, pick, settle } = render();
    pick();
    expect(el.textContent).toContain('O limite do Buscar agora acabou');
    expect(text(el.querySelector('[data-now-limit-chip]'))).toBe('Limite atingido');
    expect(text(el.querySelector('[data-now-limit]'))).toMatch(
      /^Você já usou os R\$\s29,00 do limite de dezembro\. O limite volta em 01\/01\.$/,
    );
    el.querySelector<HTMLButtonElement>('[data-now-run]')!.click();
    expect(lookupNow).not.toHaveBeenCalled();
    el.querySelector<HTMLButtonElement>('[data-now-raise]')!.click();
    settle();
    expect(el.querySelector('app-fine-lookup-now-sheet')).toBeNull();
    expect(el.querySelector('app-fine-lookup-sheet')).not.toBeNull();
    expect(el.querySelector('#fine-lookup-cap')).not.toBeNull();
  });

  it('gerente no limite: a frase sem o link, só o dono muda o limite', () => {
    role = 'MANAGER';
    usage = () => of(lookupUsage({ manualSpentCents: 5000 }));
    const { el, pick } = render();
    pick();
    expect(el.querySelector('[data-now-raise]')).toBeNull();
    expect(text(el.querySelector('[data-now-owner-only]'))).toBe(
      'Só o dono da conta pode mudar o limite.',
    );
  });

  it('400 de limite: a folha não fecha; mostra o estado de limite e relê o uso', () => {
    lookupNow.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: {
              message: 'x',
              code: 'FINES_MANUAL_CAP_REACHED',
              limitReason: 'SPEND',
              limitAvailableOn: '2027-01-01',
            },
          }),
      ),
    );
    const { fixture, el, pick } = render();
    pick();
    const before = usageCalls;
    el.querySelector<HTMLButtonElement>('[data-now-run]')!.click();
    fixture.detectChanges();
    expect(el.querySelector('app-fine-lookup-now-sheet')).not.toBeNull();
    expect(text(el.querySelector('[data-now-limit-chip]'))).toBe('Limite atingido');
    expect(text(el.querySelector('[data-now-limit]'))).toBe(
      'O limite de gasto de dezembro acabou. O limite volta em 01/01.',
    );
    expect(el.querySelector<HTMLButtonElement>('[data-now-run]')?.disabled).toBe(true);
    expect(usageCalls).toBeGreaterThan(before);
  });

  it('dois toques rápidos: um POST só; fechar com a busca em voo mantém o resultado e o "Não cobrado"', () => {
    const pending = new Subject<FineManualLookupResult>();
    lookupNow.mockReturnValue(pending.asObservable());
    const { fixture, el, pick, settle } = render();
    pick();
    const run = el.querySelector<HTMLButtonElement>('[data-now-run]')!;
    run.click();
    run.click();
    fixture.detectChanges();
    expect(lookupNow).toHaveBeenCalledTimes(1);
    expect(lookupNow).toHaveBeenCalledWith('v-1');
    expect(el.textContent).toContain('Buscando multas do RTA2C81…');
    const before = usageCalls;
    el.querySelector<HTMLButtonElement>('[data-now-close-running]')!.click();
    settle();
    expect(el.querySelector('app-fine-lookup-now-sheet')).toBeNull();
    pending.next({
      run: lookupRun({ trigger: 'MANUAL', outcome: 'FAILED' }),
      billed: false,
      priceCents: 0,
      replayed: false,
      vehicleManualLookups: 3,
      vehicleManualLimit: 5,
      manualSpentCents: 870,
      manualCapCents: 5000,
    });
    pending.complete();
    fixture.detectChanges();
    // O fim da busca relê o gasto do mês mesmo com a folha fechada.
    expect(usageCalls).toBeGreaterThan(before);
  });

  it('"Não cobrado" quando o sistema nacional não responde', () => {
    lookupNow.mockReturnValue(
      of({
        run: lookupRun({ trigger: 'MANUAL', outcome: 'FAILED' }),
        billed: false,
        priceCents: 0,
        replayed: false,
        vehicleManualLookups: 3,
        vehicleManualLimit: 5,
        manualSpentCents: 870,
        manualCapCents: 5000,
      }),
    );
    const { fixture, el, pick } = render();
    pick();
    el.querySelector<HTMLButtonElement>('[data-now-run]')!.click();
    fixture.detectChanges();
    expect(text(el.querySelector('[data-now-not-billed]'))).toBe('Não cobrado');
  });

  it('"completar" na escolha do carro abre a edição do carro sem RENAVAM', () => {
    const { el, openPicker, settle } = render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    openPicker();
    el.querySelector<HTMLButtonElement>('[data-car-renavam]')!.click();
    settle();
    expect(el.querySelector('app-fine-lookup-car-picker-sheet')).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/veiculos', 'v-2', 'editar']);
  });

  it('o resumo leva o "quando" e a próxima data do servidor', () => {
    settings = () => of(lookupSettings({ dayOfMonth: 5, nextRunDate: '2027-01-05' }));
    expect(text(render().el.querySelector('[data-lookup-plan]'))).toBe(
      'Mensal, todo dia 5, em todos os carros com RENAVAM · Próxima: 05/01',
    );
    settings = () =>
      of(
        lookupSettings({
          frequency: 'BIWEEKLY',
          effectiveFrequency: 'BIWEEKLY',
          weekday: 1,
          nextRunDate: '2026-12-21',
        }),
      );
    expect(text(render().el.querySelector('[data-lookup-plan]'))).toBe(
      'Quinzenal, segunda sim, segunda não, em todos os carros com RENAVAM · Próxima: 21/12',
    );
    settings = () =>
      of(
        lookupSettings({
          frequency: 'WEEKLY',
          effectiveFrequency: 'WEEKLY',
          weekday: 7,
          nextRunDate: '2026-12-20',
        }),
      );
    expect(text(render().el.querySelector('[data-lookup-plan]'))).toBe(
      'Semanal, todo domingo, em todos os carros com RENAVAM · Próxima: 20/12',
    );
  });

  describe('carro sem a resposta do GET (revisão a frio)', () => {
    it('GET que falha: "Não foi possível verificar", não escolhível; "Tentar de novo" relê e libera', () => {
      let fail = true;
      vehicleOverride = (id) =>
        id === 'v-1' && fail ? throwError(() => new HttpErrorResponse({ status: 500 })) : undefined;
      const { fixture, el, openPicker } = render();
      openPicker();
      expect(el.querySelector('[data-car="v-1"]')).toBeNull();
      const row = el.querySelector('[data-car-failed="v-1"]')!;
      expect(row.tagName).toBe('DIV');
      expect(text(row)).toContain('Não foi possível verificar');
      const retry = row.querySelector<HTMLButtonElement>('[data-car-retry]')!;
      expect(retry.className).toContain('min-h-[44px]');
      fail = false;
      retry.click();
      fixture.detectChanges();
      expect(el.querySelector('[data-car-failed="v-1"]')).toBeNull();
      expect(el.querySelector('[data-car="v-1"]')).not.toBeNull();
      expect(vehicleCalls.filter((id) => id === 'v-1')).toHaveLength(2);
    });

    it('sem os ids do backend: o carro espera o GET ("Verificando…") e só então vira escolhível ou sai', () => {
      settings = () => of(lookupSettings());
      const pending = new Subject<FineLookupVehicleStatus>();
      const notQueryable = new Subject<FineLookupVehicleStatus>();
      vehicleOverride = (id) =>
        id === 'v-1'
          ? pending.asObservable()
          : id === 'v-2'
            ? notQueryable.asObservable()
            : undefined;
      const { fixture, el, openPicker } = render();
      openPicker();
      expect(el.querySelector('[data-car="v-1"]')).toBeNull();
      expect(el.querySelector('[data-car-kind="checking"][data-car-off="v-1"]')).not.toBeNull();
      expect(text(el.querySelector('[data-car-off="v-2"]'))).toContain('Verificando…');
      pending.next(vehicleStatus({ vehicleId: 'v-1' }));
      pending.complete();
      notQueryable.next(vehicleStatus({ vehicleId: 'v-2', queryable: false }));
      notQueryable.complete();
      fixture.detectChanges();
      expect(el.querySelector('[data-car="v-1"]')).not.toBeNull();
      expect(el.querySelector('[data-car="v-2"], [data-car-off="v-2"]')).toBeNull();
    });
  });
});
