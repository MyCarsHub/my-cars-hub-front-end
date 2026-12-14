import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../environments/environment';
import { FinesService } from '../../services/fines.service';
import type { FineSummary } from '../../types/fine.types';
import { FinesKpis, fineKpiDetail } from './fines-kpis';

/** A página põe os tiles dentro do `@container`, como Vistorias. */
@Component({
  imports: [FinesKpis],
  template: `<div class="@container"><app-fines-kpis /></div>`,
})
class Host {}

const SUMMARY: FineSummary = {
  openCount: 6,
  openCents: 104235,
  passedToDriverCount: 4,
  passedToDriverCents: 52064,
  dueSoonCount: 2,
  dueSoonCents: 32539,
  paidThisMonthCount: 1,
  paidThisMonthCents: 19523,
};

/** FEAT-0652 — os quatro números da página Multas (canvas "Padrão Vistorias (14/12)"). */
describe('FinesKpis', () => {
  let summary: () => Observable<FineSummary>;
  let calls: number;

  beforeEach(() => {
    TestBed.resetTestingModule();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-14T15:00:00Z'));
    calls = 0;
    summary = () => of(SUMMARY);
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [{ provide: FinesService, useValue: { summary: () => (calls++, summary()) } }],
    });
  });

  afterEach(() => vi.useRealTimers());

  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const tile = (key: string) => el.querySelector<HTMLElement>(`[data-kpi="${key}"]`)!;
    const read = (key: string) =>
      Array.from(tile(key).querySelectorAll('p'))
        .map((p) => (p.textContent ?? '').replace(/\s+/g, ' ').trim())
        .join(' | ');
    return { fixture, el, tile, read };
  }

  it('quatro tiles na ordem do canvas, em reais, com a contagem na legenda', () => {
    const { el, read } = render();
    expect(calls).toBe(1);
    expect(Array.from(el.querySelectorAll('[data-kpi]')).map((t) => t.getAttribute('data-kpi'))).toEqual([
      'open',
      'dueSoon',
      'driver',
      'paidMonth',
    ]);
    expect(read('open')).toMatch(/^Em aberto \| R\$\s1\.042,35 \| 6 multas$/);
    expect(read('dueSoon')).toMatch(/^Vencem em breve \| R\$\s325,39 \| 2 multas vencem em até 7 dias$/);
    expect(read('driver')).toMatch(/^Com o motorista \| R\$\s520,64 \| 4 multas repassadas$/);
    expect(read('paidMonth')).toMatch(/^Pagas no mês \| R\$\s195,23 \| 1 multa paga em dezembro$/);
  });

  it('aparências do canvas: laranja, verde escuro, verde e branco', () => {
    const { tile } = render();
    expect(tile('open').className).toContain('bg-primary-500');
    expect(tile('dueSoon').className).toContain('bg-emerald-700');
    expect(tile('driver').className).toContain('bg-emerald-600');
    expect(tile('paidMonth').className).toContain('bg-surface');
  });

  it('2 colunas no celular e 4 quando a área de conteúdo é larga', () => {
    const { tile } = render();
    const grid = tile('open').parentElement!;
    expect(grid.className).toContain('grid-cols-2');
    expect(grid.className).toContain('@min-[820px]:grid-cols-4');
    expect(grid.getAttribute('aria-label')).toBe('Resumo das multas');
    expect(grid.closest('[class*="@container"]')).not.toBeNull();
  });

  it('enquanto carregam: a barra, nenhum número', () => {
    summary = () => new Subject<FineSummary>();
    const { tile } = render();
    expect(tile('open').querySelector('.animate-pulse')).not.toBeNull();
    expect(tile('open').textContent).not.toMatch(/\d/);
  });

  it('se o resumo falha: "—" em todos, nunca R$ 0,00', () => {
    summary = () => throwError(() => new HttpErrorResponse({ status: 500 }));
    const { tile } = render();
    for (const key of ['open', 'dueSoon', 'driver', 'paidMonth']) {
      const text = (tile(key).textContent ?? '').replace(/\s+/g, ' ');
      expect(text, key).toContain('—');
      expect(text, key).not.toMatch(/R\$|\b0\b/);
    }
  });

  it('singular: "1 multa vence", "1 multa repassada"; plural: "3 multas pagas"', () => {
    const one = { ...SUMMARY, dueSoonCount: 1, passedToDriverCount: 1, paidThisMonthCount: 3, openCount: 1 };
    expect(fineKpiDetail('open', one, 'dezembro')).toBe('1 multa');
    expect(fineKpiDetail('dueSoon', one, 'dezembro')).toBe('1 multa vence em até 7 dias');
    expect(fineKpiDetail('driver', one, 'dezembro')).toBe('1 multa repassada');
    expect(fineKpiDetail('paidMonth', one, 'dezembro')).toBe('3 multas pagas em dezembro');
  });
});

describe('FinesService.summary', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });

  it('lê GET /fines/summary sem tocar no estado da lista', () => {
    const service = TestBed.inject(FinesService);
    const http = TestBed.inject(HttpTestingController);
    let got: FineSummary | null = null;
    service.summary().subscribe((s) => (got = s));
    const req = http.expectOne(`${environment.apiUrl}/fines/summary`);
    expect(req.request.method).toBe('GET');
    req.flush(SUMMARY);
    expect(got).toEqual(SUMMARY);
    expect(service.loading()).toBe(false);
    expect(service.error()).toBeNull();
    http.verify();
  });
});
