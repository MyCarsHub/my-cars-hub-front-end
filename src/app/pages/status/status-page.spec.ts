import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicStatus, StatusComponent, StatusComponentKey, StatusLevel } from '../../types/status.types';
import { isAlwaysDarkPath, isPublicPath } from '../../services/theme-scope';
import { ThemeService } from '../../services/theme.service';
import { StatusPage, STATUS_REFRESH_MS } from './status-page';
import { StatusService } from './status.service';
import { dayLabel, incidentView, joinNames, overallUptime, summaryOf, uptimeOf, whenLabel } from './status.copy';

const KEYS: StatusComponentKey[] = ['AUTH', 'RENTALS', 'PAYMENTS', 'EMAIL', 'SIGNATURE', 'DRIVER_APP'];

function days(n: number, level: StatusLevel = 'OPERATIONAL'): StatusComponent['days'] {
  return Array.from({ length: n }, (_, i) => ({
    date: new Date(Date.UTC(2026, 9, 26 - n + i)).toISOString().slice(0, 10),
    status: level,
    uptime: level === 'UNKNOWN' ? null : 100,
  }));
}

function status(overrides: Partial<PublicStatus> = {}, level: Partial<Record<StatusComponentKey, StatusLevel>> = {}): PublicStatus {
  return {
    generatedAt: '2026-10-25T15:00:00Z',
    overall: 'OPERATIONAL',
    since: null,
    components: KEYS.map((key) => ({ key, status: level[key] ?? 'OPERATIONAL', since: null, days: days(90) })),
    incidents: [],
    ...overrides,
  };
}

describe('status copy', () => {
  const now = new Date('2026-10-25T18:00:00Z');

  it('says everything works when it does', () => {
    expect(summaryOf(status()).title).toBe('Tudo funcionando');
    expect(summaryOf(status()).tone).toBe('ok');
  });

  it('names the slow parts in plain words', () => {
    const s = status({ overall: 'DEGRADED' }, { PAYMENTS: 'SLOW', EMAIL: 'SLOW' });
    expect(summaryOf(s).title).toBe('Lentidão em Cobranças e Pix (Asaas) e Avisos por e-mail');
    expect(summaryOf(s).tone).toBe('slow');
  });

  it('says since when it is down, in Brasilia time', () => {
    const s = status({ overall: 'OUTAGE', since: '2026-10-25T17:02:00Z' }, { AUTH: 'DOWN' });
    // 17:02Z = 14:02 em Brasília, e «hoje» também é 25/10 em Brasília.
    expect(summaryOf(s, now).title).toBe('Fora do ar desde hoje às 14:02');
    expect(summaryOf(s, now).body).toContain('Entrar no sistema');
    expect(summaryOf(s, now).tone).toBe('down');
  });

  it('uses the date for an older start', () => {
    expect(whenLabel('2026-10-23T17:02:00Z', now)).toBe('23/10 às 14:02');
  });

  it('never claims everything is fine when the API did not answer', () => {
    const s = summaryOf(null);
    expect(s.title).toBe('Não conseguimos verificar agora');
    expect(s.tone).toBe('unknown');
  });

  it('says it is still checking when there is no measurement yet', () => {
    expect(summaryOf(status({ overall: 'UNKNOWN' })).title).toBe('Verificando…');
  });

  it('joins names like a person would', () => {
    expect(joinNames(['A'])).toBe('A');
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B e C');
  });

  it('writes incidents for a layperson, with no jargon', () => {
    const resolved = incidentView(
      { components: ['AUTH', 'RENTALS'], kind: 'DOWN', startedAt: '2026-10-25T14:00:00Z', resolvedAt: '2026-10-25T14:12:00Z' },
      now,
    );
    expect(resolved.parts).toBe('Entrar no sistema e Aluguéis e contratos');
    expect(resolved.kindLabel).toBe('Fora do ar');
    expect(resolved.start).toBe('Começou hoje às 11:00');
    expect(resolved.length).toBe('12 min');

    const open = incidentView(
      { components: ['PAYMENTS'], kind: 'SLOW', startedAt: '2026-10-25T14:00:00Z', resolvedAt: null },
      now,
    );
    expect(open.note).toBe('Ainda estamos resolvendo.');
    expect(open.length).toBeNull();
    for (const text of [resolved.parts, resolved.note, open.kindLabel, open.note]) {
      expect(text).not.toMatch(/api|banco de dados|job|timeout|5\d\d|http/i);
    }
  });

  it('computes the availability over the chosen window, ignoring days without data', () => {
    const c: StatusComponent = {
      key: 'AUTH',
      status: 'OPERATIONAL',
      since: null,
      days: [
        { date: '2026-10-23', status: 'UNKNOWN', uptime: null },
        { date: '2026-10-24', status: 'OPERATIONAL', uptime: 100 },
        { date: '2026-10-25', status: 'DOWN', uptime: 98 },
      ],
    };
    expect(uptimeOf(c, 30)).toBe('99,0%');
    expect(uptimeOf({ ...c, days: [] }, 30)).toBeNull();
  });

  it('averages the parts that have data, and never rounds up to 100%', () => {
    const part = (uptime: number | null): StatusComponent => ({
      key: 'AUTH',
      status: 'OPERATIONAL',
      since: null,
      days: [{ date: '2026-10-25', status: 'OPERATIONAL', uptime }],
    });
    expect(overallUptime([part(100), part(98), part(null)], 90)).toBe('99,0%');
    expect(overallUptime([part(99.99)], 90)).toBe('99,9%');
    expect(overallUptime([part(100)], 90)).toBe('100%');
    expect(overallUptime([part(null)], 90)).toBeNull();
  });

  it('says how much of a bad day was up', () => {
    expect(dayLabel({ date: '2026-10-25', status: 'DOWN', uptime: 98.26 })).toBe(
      '25/10/2026: teve queda, 98,2% no ar',
    );
  });
});

describe('StatusPage', () => {
  let get: ReturnType<typeof vi.fn<() => Observable<PublicStatus>>>;

  function render() {
    const fixture = TestBed.createComponent(StatusPage);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el };
  }

  beforeEach(() => {
    get = vi.fn(() => of(status()));
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: StatusService, useValue: { get } }],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the big summary and the six components with plain names', () => {
    const { el } = render();

    expect(el.querySelector('[data-summary-title]')?.textContent?.trim()).toBe('Tudo funcionando');
    const names = Array.from(el.querySelectorAll('[data-component] [data-name]')).map((n) => n.textContent?.trim());
    expect(names).toEqual([
      'Entrar no sistema',
      'Aluguéis e contratos',
      'Cobranças e Pix (Asaas)',
      'Avisos por e-mail',
      'Assinatura de contratos (Autentique)',
      'App do motorista',
    ]);
    expect(el.querySelector('[data-no-incidents]')).not.toBeNull();
  });

  it('paints the hero green with the uptime, the working parts and the time of the check', () => {
    const { el } = render();
    const hero = el.querySelector('[data-summary]')!;

    expect(hero.getAttribute('data-tone')).toBe('green');
    expect(hero.querySelector('[data-overall-uptime]')?.textContent?.trim()).toBe('100%');
    expect(hero.querySelector('[data-working]')?.textContent?.trim()).toBe('6 de 6 partes funcionando');
    expect(hero.querySelector('[data-updated]')?.textContent?.trim()).toBe('Conferido às 12:00');
  });

  it('paints the hero orange when a part is down, and only its chip changes', () => {
    get.mockReturnValue(of(status({ overall: 'OUTAGE', since: '2026-10-23T17:02:00Z' }, { PAYMENTS: 'DOWN' })));

    const { el } = render();

    expect(el.querySelector('[data-summary]')?.getAttribute('data-tone')).toBe('orange');
    expect(el.querySelector('[data-working]')?.textContent?.trim()).toBe('5 de 6 partes funcionando');
    expect(el.querySelector('[data-summary-body]')?.textContent).toContain('Cobranças e Pix (Asaas)');
    const chips = Array.from(el.querySelectorAll('[data-component] app-status-chip'), (c) => c.textContent?.trim());
    expect(chips.filter((c) => c === 'Fora do ar')).toHaveLength(1);
    expect(chips.filter((c) => c === 'Funcionando')).toHaveLength(5);
  });

  it('claims nothing, good or bad, before the first answer', () => {
    get.mockReturnValue(NEVER);

    const { el } = render();

    expect(el.querySelector('[data-summary-title]')?.textContent?.trim()).toBe('Verificando…');
    expect(el.querySelector('[data-loading]')).not.toBeNull();
    expect(el.querySelector('[data-retry]')).toBeNull();
    expect(el.textContent).not.toMatch(/Tudo funcionando|Não conseguimos/);
  });

  it('draws 90 bars per component by default and 30 after switching', () => {
    const { fixture, el } = render();
    const first = () => el.querySelector('[data-component]')!.querySelectorAll('[data-day]').length;
    const radios = () => Array.from(el.querySelectorAll<HTMLButtonElement>('[role="radio"]'));

    expect(first()).toBe(90);

    radios()[0].click();
    fixture.detectChanges();

    expect(first()).toBe(30);
    expect(radios().map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false']);
  });

  it('reads the days in words, by keyboard and by touch', () => {
    const { fixture, el } = render();
    const days = el.querySelector<HTMLElement>('[data-days]')!;
    const key = (name: string) => {
      days.dispatchEvent(new KeyboardEvent('keydown', { key: name }));
      fixture.detectChanges();
    };

    expect(days.getAttribute('aria-valuenow')).toBe('90');
    expect(days.getAttribute('aria-valuetext')).toContain('funcionou normalmente');
    key('ArrowLeft');
    expect(days.getAttribute('aria-valuenow')).toBe('89');
    key('Home');
    expect(days.getAttribute('aria-valuenow')).toBe('1');
    key('ArrowLeft');
    expect(days.getAttribute('aria-valuenow')).toBe('1');

    vi.spyOn(days, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 90 } as DOMRect);
    days.dispatchEvent(new MouseEvent('pointerdown', { clientX: 45.5 }));
    fixture.detectChanges();
    expect(days.getAttribute('aria-valuenow')).toBe('46');
    expect(el.querySelector('[data-picked-day]')?.textContent).toContain('funcionou normalmente');
  });

  it('shows a different height for each state: colour is never the only sign', () => {
    const levels: StatusLevel[] = ['OPERATIONAL', 'SLOW', 'DOWN', 'UNKNOWN'];
    const s = status();
    s.components[0].days = levels.map((level, i) => ({ date: `2026-10-0${i + 1}`, status: level, uptime: null }));
    get.mockReturnValue(of(s));

    const { el } = render();

    const heights = Array.from(
      el.querySelector('[data-component]')!.querySelectorAll('[data-day]'),
      (d) => Array.from(d.classList).find((c) => c.startsWith('h-')),
    );
    expect(new Set(heights).size).toBe(4);
  });

  it('shows «Não conseguimos verificar agora» and a retry button when the API fails', () => {
    get.mockReturnValue(throwError(() => new Error('down')));

    const { fixture, el } = render();

    expect(el.querySelector('[data-summary-title]')?.textContent?.trim()).toBe('Não conseguimos verificar agora');
    expect(el.querySelector('[data-component]')).toBeNull();
    expect(el.textContent).not.toContain('Tudo funcionando');

    get.mockReturnValue(of(status()));
    (el.querySelector('[data-retry]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(el.querySelector('[data-summary-title]')?.textContent?.trim()).toBe('Tudo funcionando');
  });

  it('drops a stale good answer when a later refresh fails', () => {
    vi.useFakeTimers();
    const { fixture, el } = render();
    expect(el.textContent).toContain('Tudo funcionando');

    get.mockReturnValue(throwError(() => new Error('down')));
    vi.advanceTimersByTime(STATUS_REFRESH_MS);
    fixture.detectChanges();

    expect(el.textContent).toContain('Não conseguimos verificar agora');
    expect(el.textContent).not.toContain('Tudo funcionando');
  });

  it('refreshes by itself once a minute and stops when destroyed', () => {
    vi.useFakeTimers();
    const { fixture } = render();
    expect(get).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(STATUS_REFRESH_MS * 2);
    expect(get).toHaveBeenCalledTimes(3);

    fixture.destroy();
    vi.advanceTimersByTime(STATUS_REFRESH_MS * 3);
    expect(get).toHaveBeenCalledTimes(3);
  });

  it('lists recent incidents in plain words', () => {
    get.mockReturnValue(
      of(
        status({
          incidents: [
            { components: ['SIGNATURE'], kind: 'DOWN', startedAt: '2026-10-24T14:00:00Z', resolvedAt: '2026-10-24T14:30:00Z' },
          ],
        }),
      ),
    );

    const { el } = render();

    expect(el.querySelector('[data-incident]')?.textContent).toMatch(
      /Assinatura de contratos \(Autentique\).*Começou 24\/10 às 11:00.*Fora do ar.*30 min/s,
    );
    expect(el.querySelector('[data-no-incidents]')).toBeNull();
  });

  it('is always dark, like the log-in, and lets go of the dark when it leaves', () => {
    expect(isAlwaysDarkPath('/status')).toBe(true);
    expect(isPublicPath('/status')).toBe(false);

    const { fixture } = render();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(TestBed.inject(ThemeService).resolved()).toBe('dark');
    fixture.destroy();
    expect(TestBed.inject(ThemeService).resolved()).toBe('light');
  });
});
