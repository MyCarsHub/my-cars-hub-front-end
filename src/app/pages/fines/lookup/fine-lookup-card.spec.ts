import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FineLookupCard } from './fine-lookup-card';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { NotificationService } from '../../../services/notification.service';
import { SessionService } from '../../../services/session.service';
import { VehiclesService } from '../../../services/vehicles.service';
import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import type { FineLookupUsage } from '../../../types/fine-lookup.types';
import { lookupSettings, lookupUsage } from './fine-lookup.testing';

/** FEAT-0626 + FEAT-0617 — cartão "Busca de multas" da página Multas (canvas Fase 2). */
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
        { provide: SessionService, useValue: { getCompanyRoleFromToken: () => role } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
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

  it('estado padrão: três linhas e nenhum campo, no vocabulário do dono', () => {
    const { el } = render();
    expect(el.querySelector('h2, h3')?.textContent).toContain('Busca de multas');
    expect(el.querySelector('[data-lookup-state]')?.textContent).toContain('Ligada');
    expect(el.querySelector('[data-lookup-plan]')?.textContent).toContain('Mensal, em todos os carros com RENAVAM');
    expect(el.querySelector('[data-lookup-plan]')?.textContent).toContain('Incluída no seu plano');
    const last = el.querySelector('[data-lookup-last]')?.textContent ?? '';
    expect(last).toContain('Última conferência: 02/12');
    expect(last).toContain('25 carros · 1 multa nova · Próxima: 02/01');
    expect(el.querySelector('[data-lookup-frequency]')?.textContent).toContain('Quer buscar mais vezes?');
    expect(el.querySelector('input')).toBeNull();
    expect(el.querySelector('[data-lookup-spend]')).toBeNull();
    expect(el.textContent).not.toMatch(/[Tt]eto|avulsa|SERPRO|limite por carro/);
    expect(el.textContent).toContain('Multas do sistema nacional. Multa de prefeitura pode demorar alguns dias.');
  });

  it('com gasto no mês: "Gasto com buscas em dezembro" em reais, sem chip abaixo de 80%', () => {
    usage = () => of(lookupUsage());
    const row = render().el.querySelector('[data-lookup-spend]');
    expect(row?.textContent).toContain('Gasto com buscas em dezembro');
    expect(row?.textContent).toMatch(/R\$\s8,70 de R\$\s50,00 · 3 buscas/);
    expect(row?.querySelector('[data-spend-chip]')).toBeNull();
  });

  it('perto do limite: chip âmbar "Perto do limite"; a cor fica só no chip', () => {
    usage = () => of(lookupUsage({ manualSpentCents: 4350 }));
    const chip = render().el.querySelector('[data-spend-chip]');
    expect(chip?.textContent).toContain('Perto do limite');
    expect(chip?.className).toContain('amber');
  });

  it('limite atingido: chip "Limite atingido" e "volta em 01/01"', () => {
    usage = () => of(lookupUsage({ manualSpentCents: 4930 }));
    const row = render().el.querySelector('[data-lookup-spend]');
    expect(row?.textContent).toMatch(/R\$\s49,30 de R\$\s50,00 · volta em 01\/01/);
    expect(row?.querySelector('[data-spend-chip]')?.textContent).toContain('Limite atingido');
  });

  it('toque no gasto abre "Buscas de dezembro"; dono vê "Mudar o limite"', () => {
    usage = () => of(lookupUsage());
    const { fixture, el } = render();
    el.querySelector<HTMLButtonElement>('[data-lookup-spend]')!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Buscas de dezembro');
    expect(el.querySelector('[data-usage-change-cap]')).not.toBeNull();
    expect(el.querySelector('[data-usage-billing]')?.getAttribute('href')).toBe('/billing');
  });

  it('gerente: sem "Quer buscar mais vezes?"; no gasto, só o dono muda o limite', () => {
    role = 'MANAGER';
    usage = () => of(lookupUsage());
    const { fixture, el } = render();
    expect(el.querySelector('[data-lookup-frequency]')).toBeNull();
    el.querySelector<HTMLButtonElement>('[data-lookup-spend]')!.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-usage-change-cap]')).toBeNull();
    expect(el.querySelector('[data-usage-owner-only]')?.textContent).toContain('Só o dono da conta muda o limite');
  });

  it('"?limite=avancado" (Mudar o limite do carro) abre a folha com Avançado aberto para o dono', () => {
    query = { limite: 'avancado' };
    const { el } = render();
    expect(el.querySelector('app-fine-lookup-sheet')).not.toBeNull();
    expect(el.querySelector('#fine-lookup-cap')).not.toBeNull();
  });

  it('desligada na plataforma: o cartão não aparece para ninguém', () => {
    get = () => of(lookupSettings({ lookupEnabled: false }));
    expect(render().el.querySelector('[data-fine-lookup-card]')).toBeNull();
    role = 'MANAGER';
    expect(render().el.querySelector('[data-fine-lookup-card]')).toBeNull();
  });

  it('leitura que falha esconde o cartão; uso que falha só tira as linhas dele', () => {
    usage = () => throwError(() => new Error('500'));
    const { el } = render();
    expect(el.querySelector('[data-fine-lookup-card]')).not.toBeNull();
    expect(el.querySelector('[data-lookup-last]')).toBeNull();
    get = () => throwError(() => new Error('500'));
    expect(render().el.querySelector('[data-fine-lookup-card]')).toBeNull();
  });

  it('dicas do cartão em 14 px ou mais; nada abaixo de 12 px', () => {
    usage = () => of(lookupUsage());
    const { el } = render();
    expect(el.querySelector('[class*="text-[10px]"], [class*="text-[11px]"], [class*="text-[13px]"]')).toBeNull();
    const styles = Array.from(document.querySelectorAll('style')).map((s) => s.textContent ?? '').join('\n');
    expect(styles).toMatch(/\[appListRow\][^{}]*\.t[^{}]*small[^{}]*\{\s*font-size:\s*14px/);
  });

  describe('carros sem RENAVAM (FEAT-0625)', () => {
    function withMissing(count: number, ids: string[]): void {
      get = () =>
        of({ ...lookupSettings(), vehiclesWithoutRenavam: count, vehicleIdsWithoutRenavam: ids } as FineLookupSettings);
    }

    it('com carros pendentes: "<n> carros sem RENAVAM não são conferidos" e Completar abre a lista', () => {
      withMissing(2, ['v-2', 'v-3']);
      const { fixture, el } = render();
      const row = el.querySelector('[data-lookup-renavam]');
      expect(row?.textContent).toContain('2 carros sem RENAVAM');
      expect(row?.textContent).toContain('Não são conferidos na busca');
      el.querySelector<HTMLButtonElement>('[data-lookup-renavam-complete]')!.click();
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
      expect(el.querySelector('[data-lookup-renavam]')?.textContent).toContain('1 carro sem RENAVAM');
      el.querySelector<HTMLButtonElement>('[data-lookup-renavam-complete]')!.click();
      expect(navigate).toHaveBeenCalledWith(['/veiculos', 'v-2', 'editar']);
    });

    it('contagem sem ids: a linha avisa, sem "Completar"', () => {
      withMissing(2, []);
      const { el } = render();
      expect(el.querySelector('[data-lookup-renavam]')?.textContent).toContain('2 carros sem RENAVAM');
      expect(el.querySelector('[data-lookup-renavam-complete]')).toBeNull();
    });

    it('sem carros pendentes, ou sem o campo no ar: a linha não aparece', () => {
      withMissing(0, []);
      expect(render().el.querySelector('[data-lookup-renavam]')).toBeNull();
      get = () => of(lookupSettings());
      expect(render().el.querySelector('[data-lookup-renavam]')).toBeNull();
    });
  });
});
