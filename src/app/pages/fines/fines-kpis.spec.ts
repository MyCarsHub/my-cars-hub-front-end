import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../../environments/environment';
import { FinesService } from '../../services/fines.service';
import type { FineSummary } from '../../types/fine.types';
import { FineTileKey, FinesKpis, fineDriverProgress, fineKpiDetail, fineKpiValue } from './fines-kpis';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

@Component({
  imports: [FinesKpis],
  template: `<app-fines-kpis [active]="active" (selected)="picked.push($event)" />`,
})
class Host {
  active: FineTileKey | null = null;
  picked: FineTileKey[] = [];
}

const SUMMARY: FineSummary = {
  openCount: 6,
  openCents: 104235,
  passedToDriverCount: 4,
  passedToDriverCents: 52064,
  dueSoonCount: 2,
  dueSoonCents: 32539,
  paidThisMonthCount: 1,
  paidThisMonthCents: 19523,
  responsibilityPendingCount: 3,
};

/** Canvas "Multas: redesenho (15/12)" — os quatro números, que filtram a lista. */
describe('FinesKpis', () => {
  let summary: () => Observable<FineSummary>;
  let calls: number;

  beforeEach(() => {
    TestBed.resetTestingModule();
    calls = 0;
    summary = () => of(SUMMARY);
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [{ provide: FinesService, useValue: { summary: () => (calls++, summary()) } }],
    });
  });

  function render(active: FineTileKey | null = null) {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.active = active;
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const tile = (key: string) => el.querySelector<HTMLElement>(`[data-kpi="${key}"]`)!;
    const read = (key: string) =>
      Array.from(tile(key).querySelectorAll('p'))
        .map((p) => (p.textContent ?? '').replace(/\s+/g, ' ').trim())
        .join(' | ');
    return { fixture, el, tile, read };
  }

  it('quatro tiles na ordem do canvas, alinhados à esquerda, com ícone e legenda', () => {
    const { el, read, tile } = render();
    expect(calls).toBe(1);
    expect(Array.from(el.querySelectorAll('[data-kpi]')).map((t) => t.getAttribute('data-kpi'))).toEqual([
      'open',
      'driver',
      'decide',
      'dueSoon',
    ]);
    expect(read('open')).toMatch(/^Em aberto \| R\$\s1\.042,35 \| 6 multas$/);
    expect(read('driver')).toMatch(/^Com o motorista \| R\$\s520,64 \| 4 multas repassadas$/);
    expect(read('decide')).toBe('A decidir | 3 | Falta decidir quem paga');
    expect(read('dueSoon')).toMatch(/^Vencem em 7 dias \| 2 \| R\$\s325,39$/);
    for (const key of ['open', 'driver', 'decide', 'dueSoon']) {
      expect(tile(key).querySelector('app-kpi-glyph'), key).not.toBeNull();
      expect(tile(key).className, key).not.toContain('text-center');
    }
  });

  it('cores do canvas: laranja, verde, escuro, escuro com o número em vermelho', () => {
    const { tile } = render();
    expect(tile('open').className).toContain('bg-primary-500');
    expect(tile('driver').className).toContain('bg-emerald-600');
    expect(tile('decide').className).toContain('bg-surface');
    expect(tile('dueSoon').className).toContain('bg-surface');
    expect(tile('dueSoon').querySelector('[data-kpi-value]')!.className).toContain('text-rose-700');
    expect(tile('decide').querySelector('[data-kpi-value]')!.className).not.toContain('text-rose');
  });

  it('grade de IPVA: 2 colunas no celular e 4 a partir do iPad; escada na entrada', () => {
    const { tile } = render();
    const grid = tile('open').parentElement!;
    expect(grid.className).toContain('grid-cols-2');
    expect(grid.className).toContain('md:grid-cols-4');
    expect(grid.className).toContain('gap-3');
    expect(grid.getAttribute('aria-label')).toBe('Resumo das multas');
    expect(tile('decide').className).toContain('enter-up');
    expect(tile('decide').style.getPropertyValue('--stagger-i')).toBe('2');
  });

  it('tocar qualquer tile filtra, "Com o motorista" também (paidBy=DRIVER)', () => {
    const { fixture, tile } = render();
    tile('open').click();
    tile('decide').click();
    tile('dueSoon').click();
    tile('driver').click();
    expect(fixture.componentInstance.picked).toEqual(['open', 'decide', 'dueSoon', 'driver']);
    expect(tile('driver').getAttribute('role')).toBe('button');
  });

  it('contrato novo: "Com o motorista" lê o assumido e a barra é pago/assumido', () => {
    const next: FineSummary = {
      ...SUMMARY,
      driverAssumedCount: 5,
      driverAssumedCents: 80000,
      driverAssumedPaidCents: 20000,
      responsibilityPendingCents: 58700,
    };
    summary = () => of(next);
    const { tile, read } = render();
    expect(read('driver')).toMatch(/^Com o motorista \| R\$\s800,00 \| 5 multas repassadas$/);
    expect(tile('driver').querySelector<HTMLElement>('[data-kpi-progress] div')!.style.width).toBe('25%');
    expect(fineKpiDetail('decide', next)).toBe('R$\u00a0587,00');
    expect(fineDriverProgress({ ...next, driverAssumedCents: 0 })).toBeNull();
  });

  it('resumo antigo (sem os campos novos): "Com o motorista" cai no repassado e não tem barra', () => {
    const { tile, read } = render();
    expect(read('driver')).toMatch(/R\$\s520,64 \| 4 multas repassadas$/);
    expect(tile('driver').querySelector('[data-kpi-progress]')).toBeNull();
    expect(fineKpiDetail('decide', SUMMARY)).toBe('Falta decidir quem paga');
  });

  it('o tile ativo ganha o anel e "Filtrando"; os outros não', () => {
    const { tile } = render('decide');
    expect(tile('decide').getAttribute('aria-pressed')).toBe('true');
    expect(tile('decide').className).toContain('ring-2');
    expect(tile('decide').querySelector('[data-kpi-filtering]')?.textContent?.trim()).toBe('Filtrando');
    expect(tile('open').getAttribute('aria-pressed')).toBe('false');
    expect(tile('open').querySelector('[data-kpi-filtering]')).toBeNull();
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
    for (const key of ['open', 'driver', 'decide', 'dueSoon']) {
      const text = (tile(key).textContent ?? '').replace(/\s+/g, ' ');
      expect(text, key).toContain('—');
      expect(text, key).not.toMatch(/R\$|\b0\b/);
    }
  });

  it('singular e plural da legenda; resumo antigo sem a contagem "A decidir" vira 0', () => {
    const one = { ...SUMMARY, passedToDriverCount: 1, openCount: 1, responsibilityPendingCount: undefined };
    expect(fineKpiDetail('open', one)).toBe('1 multa');
    expect(fineKpiDetail('driver', one)).toBe('1 multa repassada');
    expect(fineKpiValue('decide', one)).toBe(0);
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
