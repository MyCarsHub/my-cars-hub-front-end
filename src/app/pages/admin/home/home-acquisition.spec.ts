import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { HomeAcquisition, funnelRow } from './home-acquisition';
import { AdminHomeService } from './admin-home.service';
import { ApiErrorService } from '../../../services/api-error.service';
import type { AcquisitionFunnel, AcquisitionFunnelRow } from '../../../types/admin-home.types';

const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

const row = (
  source: string | null,
  medium: string | null,
  companies: number,
  withVehicle: number,
  withRental: number,
  paying: number,
  referralCode: string | null = null,
): AcquisitionFunnelRow => ({ source, medium, referralCode, companies, withVehicle, withRental, paying });

const FUNNEL: AcquisitionFunnel = {
  from: '2026-08-30',
  to: '2026-11-27',
  includeInternal: false,
  total: row(null, null, 6, 3, 1, 1),
  // O servidor ordena por cadastros; "Sem origem" pode vir no meio e a tela o põe no fim.
  channels: [row('tiktok', 'bio', 3, 2, 1, 1), row(null, null, 2, 1, 0, 0), row('google', 'cpc', 1, 0, 0, 0)],
  referralCodes: [row(null, null, 1, 1, 0, 0, 'MANOLO')],
};

/**
 * "De onde vêm os clientes" (canvas CanalFunil, aprovado em 27/11): segue o período e o escopo da
 * Visão geral, mostra cada canal do cadastro ao pagante, "Sem origem" e Total no fim, e os códigos
 * de indicação embaixo.
 */
describe('HomeAcquisition', () => {
  function render(get: ReturnType<typeof vi.fn>, includeInternal = false) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [HomeAcquisition],
      providers: [ApiErrorService, { provide: AdminHomeService, useValue: { acquisitionFunnel: get } }],
    });
    const fixture = TestBed.createComponent(HomeAcquisition);
    fixture.componentRef.setInput('range', { from: '2026-08-30', to: '2026-11-27' });
    fixture.componentRef.setInput('includeInternal', includeInternal);
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();
    return { host: fixture.nativeElement as HTMLElement, fixture };
  }

  it('pede o período e o escopo da página', () => {
    const get = vi.fn().mockReturnValue(of(FUNNEL));
    render(get, true);
    expect(get).toHaveBeenCalledWith({ from: '2026-08-30', to: '2026-11-27' }, true);
  });

  it('o cadastro da bio do TikTok aparece na linha "tiktok / bio" com cada degrau', () => {
    const { host } = render(vi.fn().mockReturnValue(of(FUNNEL)));
    const tiktok = host.querySelector('[data-acq-row="tiktok / bio"]');
    expect(text(tiktok?.querySelector('b'))).toBe('tiktok / bio');
    expect(text(tiktok)).toContain('Link da bio do TikTok');
    expect(text(tiktok?.querySelector('[data-step="companies"]'))).toBe('3');
    expect(text(tiktok?.querySelector('[data-step="vehicle"]'))).toBe('2');
    expect(text(tiktok?.querySelector('[data-pct="vehicle"]'))).toBe('67%');
    expect(text(tiktok?.querySelector('[data-step="paying"]'))).toBe('1');
    expect(text(tiktok?.querySelector('[data-pct="paying"]'))).toBe('33%');
  });

  it('"Sem origem" e Total sempre no fim dos canais; códigos de indicação embaixo', () => {
    const { host } = render(vi.fn().mockReturnValue(of(FUNNEL)));
    const names = Array.from(host.querySelectorAll('[data-testid="acq-channels"] [data-acq-row]')).map((li) =>
      li.getAttribute('data-acq-row'),
    );
    expect(names).toEqual(['tiktok / bio', 'google / cpc', 'Sem origem', 'Total']);
    expect(text(host.querySelector('[data-testid="acq-codes"] [data-acq-row="MANOLO"] [data-step="companies"]'))).toBe('1');
  });

  it('o subtítulo diz o período que o servidor usou', () => {
    const { host } = render(vi.fn().mockReturnValue(of(FUNNEL)));
    expect(text(host.querySelector('[data-testid="acq-subtitle"]'))).toMatch(
      /^Empresas criadas de .+ a .+ · cada canal do cadastro ao pagante$/,
    );
  });

  it('sem códigos de indicação, o bloco de códigos não aparece', () => {
    const { host } = render(vi.fn().mockReturnValue(of({ ...FUNNEL, referralCodes: [] })));
    expect(host.querySelector('[data-testid="acq-codes"]')).toBeNull();
  });

  it('falha do servidor vira um aviso no card, sem derrubar a Visão geral', () => {
    const { host } = render(vi.fn().mockReturnValue(throwError(() => new Error('500'))));
    expect(text(host.querySelector('[data-testid="acq-error"]'))).toBe(
      'Não foi possível carregar a origem dos cadastros.',
    );
  });

  it('canal sem cadastros não divide por zero', () => {
    const v = funnelRow(row('x', null, 0, 0, 0, 0), 'channel');
    expect(v.steps.map((s) => s.pctLabel)).toEqual(['—', '—', '—']);
    expect(v.name).toBe('x');
  });
});
