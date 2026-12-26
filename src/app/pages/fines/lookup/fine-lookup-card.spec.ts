import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FineLookupCard } from './fine-lookup-card';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { ImpersonationService } from '../../../services/impersonation.service';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { NotificationService } from '../../../services/notification.service';
import { NotificationFeedService } from '../../../services/notification-feed.service';
import { SessionService } from '../../../services/session.service';
import { VehiclesService } from '../../../services/vehicles.service';
import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import type { FineLookupUsage } from '../../../types/fine-lookup.types';
import { lookupSettings, lookupUsage } from './fine-lookup.testing';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

/** FEAT-0626 + FEAT-0617 + FEAT-0652 — cartão "Busca de multas" da página Multas (canvas Fase 2). */
describe('FineLookupCard', () => {
  let role: string | null;
  let get: () => Observable<FineLookupSettings>;
  let usage: () => Observable<FineLookupUsage>;
  let query: Record<string, string>;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    role = 'OWNER';
    get = () => of(lookupSettings());
    usage = () => of(lookupUsage({ manualSpentCents: 0 }));
    query = {};
    TestBed.configureTestingModule({
      imports: [FineLookupCard],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useFactory: () => ({ snapshot: { queryParamMap: convertToParamMap(query) } }) },
        { provide: FineLookupSettingsService, useValue: { get: () => get(), update: vi.fn() } },
        { provide: FineLookupService, useValue: { usage: () => usage() } },
        {
          provide: SessionService,
          useValue: { getCompanyRoleFromToken: () => role, getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() },
        },
        { provide: ImpersonationService, useValue: { active: signal(false) } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
        { provide: NotificationFeedService, useValue: { refreshUnreadCount: vi.fn(() => of({ count: 0 })) } },
        {
          provide: VehiclesService,
          useValue: {
            list: () =>
              of({
                content: [
                  { id: 'v-2', plate: 'SUV4E21', model: 'Kwid 1.0', yearModel: 2023 },
                  { id: 'v-3', plate: 'PXA9B07', model: 'Mobi 1.0', yearModel: 2021 },
                  { id: 'v-4', plate: 'ABC1D23', model: 'Onix 1.0', yearModel: 2022 },
                ],
                page: 0,
                size: 500,
                total: 3,
              }),
          },
        },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  function render() {
    const fixture = TestBed.createComponent(FineLookupCard);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('dono: chip "Ativa", uma linha de resumo, "Editar" outline e "Buscar agora" verde; nada mais', () => {
    const { el } = render();
    expect(el.querySelector('h2')?.textContent).toContain('Busca de multas');
    expect(el.querySelector('[data-lookup-state]')?.textContent?.trim()).toBe('Ativa');
    expect(el.querySelector('[data-lookup-plan]')?.textContent?.trim()).toBe(
      'Mensal, nos carros alugados no mês · Próxima: 02/01',
    );
    const edit = el.querySelector<HTMLButtonElement>('[data-lookup-frequency]');
    expect(edit?.textContent?.trim()).toBe('Editar');
    expect(edit?.getAttribute('aria-haspopup')).toBe('dialog');
    expect(edit?.className).toContain('border-edge');
    expect(edit?.className).not.toContain('bg-primary');
    // Canvas "Multas: redesenho (15/12)": "Editar" outline, depois "Buscar agora" verde sólido
    // (emerald-700: o texto branco passa o AA); o laranja fica só no "Nova multa".
    expect(Array.from(el.querySelectorAll('button')).map((x) => x.textContent?.trim())).toEqual(['Editar', 'Buscar agora']);
    const now = el.querySelector<HTMLButtonElement>('[data-lookup-now]')!;
    expect(now.className).toContain('bg-emerald-700');
    expect(now.className).toContain('text-white');
    expect(now.className).toContain('min-h-[44px]');
    expect(now.className).not.toContain('bg-primary');
    expect(el.querySelector('input')).toBeNull();
    // O gasto, a última conferência e a origem moram dentro da folha agora.
    expect(el.querySelector('[data-lookup-spend], [data-lookup-last], [data-lookup-source]')).toBeNull();
    expect(el.textContent).not.toMatch(/[Tt]eto|avulsa|SERPRO|limite por carro|Desligad/);
  });

  it('frequência paga: o resumo diz a que o job aplica', () => {
    get = () => of(lookupSettings({ frequency: 'WEEKLY', effectiveFrequency: 'WEEKLY' }));
    expect(render().el.querySelector('[data-lookup-plan]')?.textContent).toContain('Semanal, nos carros alugados no mês');
  });

  it('"Editar" abre "Configurar" com o limite, o uso do mês, a última conferência e a origem', () => {
    usage = () => of(lookupUsage());
    const { fixture, el } = render();
    el.querySelector<HTMLButtonElement>('[data-lookup-frequency]')!.click();
    fixture.detectChanges();
    const sheet = el.querySelector('app-fine-lookup-sheet')!;
    expect(sheet).not.toBeNull();
    expect(sheet.querySelector('[data-lookup-last]')?.textContent).toMatch(/Última conferência 02\/12 · 25 carros · 1 multa nova/);
    expect(sheet.querySelector('[data-lookup-spend]')?.textContent).toMatch(
      /Usado em dezembro\s*R\$\s11,70 de R\$\s50,00\s*3 buscas com Buscar agora/,
    );
    const meter = sheet.querySelector('[data-lookup-spend] [role="meter"]')!;
    expect(meter.getAttribute('aria-valuenow')).toBe('1170');
    expect(meter.getAttribute('aria-valuemax')).toBe('5000');
    expect(sheet.querySelector('[data-spend-chip]')).toBeNull();
    expect(sheet.querySelector('#fine-lookup-cap')).not.toBeNull();
    expect(sheet.querySelector('[data-lookup-source]')?.textContent).toContain(
      'Multas do sistema nacional. Multa de prefeitura pode demorar alguns dias.',
    );
  });

  it('gasto perto do limite: o chip âmbar fica dentro da folha; a cor só no chip', () => {
    usage = () => of(lookupUsage({ manualSpentCents: 4350 }));
    const { fixture, el } = render();
    el.querySelector<HTMLButtonElement>('[data-lookup-frequency]')!.click();
    fixture.detectChanges();
    const chip = el.querySelector('[data-spend-chip]');
    expect(chip?.textContent).toContain('Perto do limite');
    expect(chip?.className).toContain('amber');
  });

  it('limite atingido: chip "Limite atingido" e "Volta em 01/01" na folha', () => {
    usage = () => of(lookupUsage({ manualSpentCents: 4680 }));
    const { fixture, el } = render();
    el.querySelector<HTMLButtonElement>('[data-lookup-frequency]')!.click();
    fixture.detectChanges();
    const row = el.querySelector('[data-lookup-spend]');
    expect(row?.textContent).toMatch(/12 buscas com Buscar agora · Volta em 01\/01/);
    expect(row?.textContent).toMatch(/R\$\s46,80 de R\$\s50,00/);
    expect(row?.querySelector('[data-spend-chip]')?.textContent).toContain('Limite atingido');
  });

  it('gerente: o mesmo cartão com "Ver" no lugar de "Editar"; abre a folha de uso, só leitura', () => {
    role = 'MANAGER';
    const { fixture, el } = render();
    expect(el.querySelector('[data-fine-lookup-card]')).not.toBeNull();
    expect(el.querySelector('[data-lookup-state]')?.textContent?.trim()).toBe('Ativa');
    expect(el.querySelector('[data-lookup-frequency]')).toBeNull();
    const view = el.querySelector<HTMLButtonElement>('[data-lookup-view]')!;
    expect(view.textContent?.trim()).toBe('Ver');
    expect(view.className).toContain('border-edge');
    view.click();
    fixture.detectChanges();
    expect(el.querySelector('app-fine-lookup-sheet')).toBeNull();
    expect(el.textContent).toContain('Buscas de dezembro');
    expect(el.querySelector('[data-usage-last]')?.textContent).toMatch(/Última conferência\s*25 carros · 1 multa nova\s*02\/12/);
    expect(el.querySelector('[data-usage-spent]')?.textContent).toMatch(/R\$\s0,00/);
    expect(el.querySelector('[data-usage-billing]')?.getAttribute('href')).toBe('/billing');
    expect(el.querySelector('[data-usage-change-cap]')).toBeNull();
    expect(el.querySelector('[data-usage-owner-only]')?.textContent).toContain('Só o dono da conta muda o limite');
  });

  it('gerente sem o uso do mês: o cartão fica, sem botão', () => {
    role = 'MANAGER';
    usage = () => throwError(() => new Error('500'));
    const { el } = render();
    expect(el.querySelector('[data-fine-lookup-card]')).not.toBeNull();
    expect(el.querySelector('button')).toBeNull();
  });

  it('dono: "Ver buscas do mês" fecha "Configurar" e abre a de uso; "Mudar o limite" volta com o foco no limite', () => {
    usage = () => of(lookupUsage());
    const { fixture, el } = render();
    el.querySelector<HTMLButtonElement>('[data-lookup-frequency]')!.click();
    fixture.detectChanges();
    const link = el.querySelector<HTMLButtonElement>('[data-lookup-usage-open]')!;
    expect(link.textContent?.trim()).toBe('Ver buscas do mês');
    expect(link.className).toContain('min-h-[44px]');
    link.click();
    vi.advanceTimersByTime(400);
    fixture.detectChanges();
    expect(el.querySelector('app-fine-lookup-sheet')).toBeNull();
    expect(el.textContent).toContain('Buscas de dezembro');
    expect(el.querySelector('[data-usage-billing]')?.getAttribute('href')).toBe('/billing');
    el.querySelector<HTMLButtonElement>('[data-usage-change-cap]')!.click();
    vi.advanceTimersByTime(400);
    fixture.detectChanges();
    expect(el.querySelector('app-fine-lookup-sheet')).not.toBeNull();
    expect(el.querySelector('#fine-lookup-cap')?.hasAttribute('data-autofocus')).toBe(true);
  });

  it('ícone verde com a busca ativa', () => {
    expect(render().el.querySelector('[data-lookup-icon]')?.className).toContain('emerald');
  });

  it('gerente com "?limite=avancado": a folha não abre', () => {
    role = 'MANAGER';
    query = { limite: 'avancado' };
    expect(render().el.querySelector('app-fine-lookup-sheet')).toBeNull();
  });

  it('"?limite=avancado" (Mudar o limite do carro) abre "Configurar" com o foco no limite para o dono', () => {
    query = { limite: 'avancado' };
    const { el } = render();
    expect(el.querySelector('app-fine-lookup-sheet')).not.toBeNull();
    expect(el.querySelector('#fine-lookup-cap')?.hasAttribute('data-autofocus')).toBe(true);
  });

  it('desligada na plataforma: o cartão some para todos (decisão do dono: sem estado "Desligada")', () => {
    get = () => of(lookupSettings({ lookupEnabled: false }));
    expect(render().el.querySelector('[data-fine-lookup-card]')).toBeNull();
    role = 'MANAGER';
    expect(render().el.querySelector('[data-fine-lookup-card]')).toBeNull();
  });

  it('sem frequência: chip neutro "Sem busca automática" e nenhuma "Próxima", mesmo com a passada no uso', () => {
    get = () => of(lookupSettings({ frequency: 'NONE', effectiveFrequency: 'NONE', nextRunDate: null }));
    usage = () => of(lookupUsage({ nextPassAt: '2026-12-19T06:00:00Z' }));
    const { el } = render();
    expect(el.querySelector('[data-lookup-state]')?.textContent?.trim()).toBe('Sem busca automática');
    expect(el.querySelector('[data-lookup-plan]')).toBeNull();
    expect(el.textContent).not.toContain('Próxima');
    expect(el.textContent).not.toContain('Ativa');
  });

  it('leitura que falha esconde o cartão; uso que falha só tira a próxima do resumo', () => {
    usage = () => throwError(() => new Error('500'));
    const { el } = render();
    expect(el.querySelector('[data-fine-lookup-card]')).not.toBeNull();
    expect(el.querySelector('[data-lookup-plan]')?.textContent?.trim()).toBe('Mensal, nos carros alugados no mês');
    get = () => throwError(() => new Error('500'));
    expect(render().el.querySelector('[data-fine-lookup-card]')).toBeNull();
  });

  it('alvos de 44 px e nada abaixo de 12 px no cartão', () => {
    const { el } = render();
    expect(el.querySelector('[class*="text-[10px]"], [class*="text-[11px]"]')).toBeNull();
    expect(el.querySelector('[data-lookup-frequency]')?.className).toContain('min-h-[44px]');
  });

  describe('carros sem RENAVAM (FEAT-0625)', () => {
    function withMissing(count: number, ids: string[]): void {
      get = () =>
        of({ ...lookupSettings(), vehiclesWithoutRenavam: count, vehicleIdsWithoutRenavam: ids } as FineLookupSettings);
    }

    it('com carros pendentes: o link "<n> carros sem RENAVAM: completar" abre a lista', () => {
      withMissing(2, ['v-2', 'v-3']);
      const { fixture, el } = render();
      const link = el.querySelector<HTMLButtonElement>('[data-lookup-renavam]')!;
      expect(link.textContent?.trim()).toBe('2 carros sem RENAVAM: completar');
      expect(link.className).toContain('min-h-[44px]');
      link.click();
      fixture.detectChanges();
      expect(el.textContent).toContain('A busca de multas pula esses carros. O RENAVAM está no documento do carro (CRLV).');
      const cars = Array.from(el.querySelectorAll('[data-renavam-car]'));
      expect(cars.map((c) => c.getAttribute('href'))).toEqual(['/veiculos/v-2/editar', '/veiculos/v-3/editar']);
      expect(cars[0].textContent).toContain('Kwid 1.0 · 2023');
      expect(cars[0].textContent).toContain('Completar o cadastro');
    });

    it('com um carro só: Completar abre direto a edição dele', () => {
      withMissing(1, ['v-2']);
      const { el } = render();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      expect(el.querySelector('[data-lookup-renavam]')?.textContent).toContain('1 carro sem RENAVAM: completar');
      el.querySelector<HTMLButtonElement>('[data-lookup-renavam]')!.click();
      expect(navigate).toHaveBeenCalledWith(['/veiculos', 'v-2', 'editar']);
    });

    it('contagem sem ids: a linha avisa, sem link', () => {
      withMissing(2, []);
      const { el } = render();
      expect(el.querySelector('[data-lookup-renavam]')?.textContent?.trim()).toBe('2 carros sem RENAVAM');
      expect(el.querySelector('button[data-lookup-renavam]')).toBeNull();
    });

    it('sem carros pendentes, ou sem o campo no ar: a linha não aparece', () => {
      withMissing(0, []);
      expect(render().el.querySelector('[data-lookup-renavam]')).toBeNull();
      get = () => of(lookupSettings());
      expect(render().el.querySelector('[data-lookup-renavam]')).toBeNull();
    });
  });
});
