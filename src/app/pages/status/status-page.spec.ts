import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicStatus, StatusComponent, StatusComponentKey, StatusLevel } from '../../types/status.types';
import { isAlwaysDarkPath, isPublicPath } from '../../services/theme-scope';
import { ThemeService } from '../../services/theme.service';
import { StatusPage, STATUS_REFRESH_MS } from './status-page';
import { StatusService } from './status.service';
import {
  dayLabel,
  daysWithoutFailure,
  incidentView,
  joinNames,
  overallUptime,
  summaryOf,
  troubleFor,
  uptimeOf,
  whenLabel,
} from './status.copy';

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

const every = (level: StatusLevel) =>
  Object.fromEntries(KEYS.map((key) => [key, level])) as Record<StatusComponentKey, StatusLevel>;

/** O monitor começou há `n` dias: antes disso não há medida. */
function measuredFor(s: PublicStatus, n: number): PublicStatus {
  for (const c of s.components)
    c.days = c.days.map((d, i) => (i < 90 - n ? { ...d, status: 'UNKNOWN', uptime: null } : d));
  return s;
}

describe('status copy', () => {
  const now = new Date('2026-10-25T18:00:00Z');

  it('says everything works when it does', () => {
    expect(summaryOf(status()).title).toBe('Tudo funcionando');
    expect(summaryOf(status()).tone).toBe('ok');
  });

  it('names the one slow part, counts several, and blames the whole only when all are slow', () => {
    const one = summaryOf(status({ overall: 'DEGRADED' }, { PAYMENTS: 'SLOW' }), now);
    expect(one.title).toBe('Cobranças e Pix com lentidão');
    expect(one.tone).toBe('slow');

    const two = summaryOf(status({ overall: 'DEGRADED' }, { PAYMENTS: 'SLOW', EMAIL: 'SLOW' }), now);
    expect(two.title).toBe('2 partes com lentidão');
    expect(two.body).toContain('Cobranças e Pix (Asaas) e Avisos por e-mail');
    expect(two.body).toMatch(/^Está funcionando, mas/);

    expect(summaryOf(status({ overall: 'DEGRADED' }, every('SLOW')), now).title).toBe('MyCarsHub com lentidão');
  });

  it('says WHICH part is down and since when, in Brasilia time', () => {
    const since = '2026-10-25T17:02:00Z';
    // 17:02Z = 14:02 em Brasília, e «hoje» também é 25/10 em Brasília.
    const one = summaryOf(status({ overall: 'OUTAGE', since }, { PAYMENTS: 'DOWN', EMAIL: 'SLOW' }), now);
    expect(one.title).toBe('Cobranças e Pix fora do ar desde hoje às 14:02');
    expect(one.body).toContain('Cobranças e Pix (Asaas)');
    expect(one.body).toContain('Com lentidão: Avisos por e-mail');
    expect(one.tone).toBe('down');

    const two = summaryOf(status({ overall: 'OUTAGE', since }, { PAYMENTS: 'DOWN', EMAIL: 'DOWN' }), now);
    expect(two.title).toBe('2 partes fora do ar');

    const all = summaryOf(status({ overall: 'OUTAGE', since }, every('DOWN')), now);
    expect(all.title).toBe('MyCarsHub fora do ar desde hoje às 14:02');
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
    expect([resolved.day, resolved.month]).toEqual(['25', 'out']);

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

  it('averages the parts that have data, and never writes 99,99 as 100%', () => {
    const part = (uptime: number | null): StatusComponent => ({
      key: 'AUTH',
      status: 'OPERATIONAL',
      since: null,
      days: [{ date: '2026-10-25', status: 'OPERATIONAL', uptime }],
    });
    expect(overallUptime([part(100), part(98), part(null)], 90)).toBe(99);
    expect(overallUptime([part(99.99)], 90)).toBeCloseTo(99.99);
    expect(uptimeOf(part(99.99), 90)).toBe('99,9%');
    expect(uptimeOf(part(100), 90)).toBe('100%');
    expect(overallUptime([part(null)], 90)).toBeNull();
  });

  it('counts the days since the last failure, and never claims more than was measured', () => {
    const down = (startedAt: string, resolvedAt: string | null) =>
      ({ components: ['EMAIL'], kind: 'DOWN', startedAt, resolvedAt }) as PublicStatus['incidents'][number];
    const ended = status({ incidents: [down('2026-10-22T10:00:00Z', '2026-10-22T11:00:00Z')] });
    expect(daysWithoutFailure(ended)).toEqual({ days: 3, detail: 'A última foi em 22/10' });
    // 02:30Z do dia 23 ainda é dia 22 em Brasília.
    const late = status({ incidents: [down('2026-10-22T23:00:00Z', '2026-10-23T02:30:00Z')] });
    expect(daysWithoutFailure(late).days).toBe(3);
    const today = status({ incidents: [down('2026-10-25T10:00:00Z', '2026-10-25T11:00:00Z')] });
    expect(daysWithoutFailure(today)).toEqual({ days: 0, detail: 'A última foi hoje' });

    const slowOnly = status({ incidents: [{ ...down('2026-10-22T10:00:00Z', '2026-10-22T11:00:00Z'), kind: 'SLOW' }] });
    expect(daysWithoutFailure(measuredFor(slowOnly, 62)).days).toBe(62);
    expect(daysWithoutFailure(measuredFor(status(), 0)).days).toBeNull();
    expect(daysWithoutFailure(status({}, { AUTH: 'DOWN' })).days).toBe(0);
  });

  it('a day nobody measured is not a day without failure', () => {
    const s = status({
      incidents: [
        { components: ['EMAIL'], kind: 'DOWN', startedAt: '2026-10-15T10:00:00Z', resolvedAt: '2026-10-15T11:00:00Z' },
      ],
    });
    // Dez dias de calendário depois do dia 15, mas o monitor não viu de 18 a 21.
    for (const c of s.components)
      c.days = c.days.map((d) =>
        d.date >= '2026-10-18' && d.date <= '2026-10-21' ? { ...d, status: 'UNKNOWN', uptime: null } : d,
      );
    expect(daysWithoutFailure(s)).toEqual({ days: 6, detail: 'A última foi em 15/10' });

    // Ontem caiu e hoje ainda não foi medido: zero dias, e a última não foi hoje.
    const fresh = status({
      incidents: [
        { components: ['EMAIL'], kind: 'DOWN', startedAt: '2026-10-24T10:00:00Z', resolvedAt: '2026-10-24T11:00:00Z' },
      ],
    });
    for (const c of fresh.components) c.days = c.days.slice(0, -1);
    expect(daysWithoutFailure(fresh)).toEqual({ days: 0, detail: 'A última foi em 24/10' });
  });

  it('an incident still open counts as a failure today, even if its part no longer says so', () => {
    const open = status({
      incidents: [{ components: ['EMAIL'], kind: 'DOWN', startedAt: '2026-10-22T10:00:00Z', resolvedAt: null }],
    });
    expect(daysWithoutFailure(open)).toEqual({ days: 0, detail: 'A última foi hoje' });
  });

  it('says how long the trouble lasts, from the first part that failed', () => {
    const s = status({ overall: 'OUTAGE' }, { AUTH: 'DOWN', EMAIL: 'DOWN' });
    expect(troubleFor(s, 'DOWN')).toBeNull();
    s.components[0].since = '2026-10-25T14:13:00Z';
    expect(troubleFor(s, 'DOWN')).toBe('47 min');
    s.components[3].since = '2026-10-25T11:30:00Z';
    expect(troubleFor(s, 'DOWN')).toBe('3 h');
    s.components[3].since = '2026-10-23T11:30:00Z';
    expect(troubleFor(s, 'DOWN')).toBe('2 dias');
  });

  it('says how much of a bad day was up', () => {
    expect(dayLabel({ date: '2026-10-25', status: 'DOWN', uptime: 98.26 })).toBe(
      '25/10/2026: teve queda, 98,2% no ar',
    );
    expect(dayLabel({ date: '2026-10-25', status: 'OPERATIONAL', uptime: 99.31 })).toBe(
      '25/10/2026: funcionou normalmente, 99,3% no ar',
    );
    expect(dayLabel({ date: '2026-10-25', status: 'OPERATIONAL', uptime: 100 })).toBe(
      '25/10/2026: funcionou normalmente',
    );
  });

  it('a floating-point crumb does not take a tenth away', () => {
    const c = { key: 'AUTH', status: 'OPERATIONAL', since: null } as const;
    const day = (uptime: number) => ({ date: '2026-10-25', status: 'OPERATIONAL', uptime }) as const;
    // (97 + 97 + 98,2) / 3 dá 97,39999999999999 no computador.
    expect(uptimeOf({ ...c, days: [day(97), day(97), day(98.2)] }, 90)).toBe('97,4%');
  });
});

const text = (el: Element, selector: string) =>
  el.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();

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

  it('opens like the dashboard: state, average, days without failure and one block per part', () => {
    const { el } = render();

    expect(el.querySelector('[data-summary]')?.classList).toContain('bg-primary-500');
    expect(text(el, '[data-updated]')).toBe('Conferido às 12:00');
    expect(text(el, '[data-overall-uptime] [data-kpi-value]')).toContain('100%');
    expect(el.querySelector('[data-overall-uptime] [data-kpi-ring]')).not.toBeNull();
    // O número arredondado do anel não aparece: só o do cartão, com a casa decimal.
    expect(el.querySelector('[data-overall-uptime]')?.classList).toContain('[&_[data-kpi-ring]_span]:hidden');
    expect(text(el, '[data-days-without-failure] [data-kpi-value] .sr-only')).toBe('90 dias');
    expect(text(el, '[data-working] p')).toBe('6 de 6');
    expect(el.querySelectorAll('[data-block][data-level="OPERATIONAL"]')).toHaveLength(6);
    expect(el.querySelector('[data-badge]')).toBeNull();
  });

  it('an outage is said by words, a badge, an empty block and the first card, never by colour alone', () => {
    get.mockReturnValue(of(status({ overall: 'OUTAGE', since: '2026-10-25T14:13:00Z' }, { PAYMENTS: 'DOWN' })));

    const { el } = render();

    expect(text(el, '[data-summary-title]')).toContain('Cobranças e Pix fora do ar');
    expect(text(el, '[data-badge]')).toBe('Fora do ar');
    expect(text(el, '[data-trouble]')).toContain('Fora do ar');
    expect(text(el, '[data-trouble] .sr-only')).toBe('47 min');
    expect(el.querySelector('[data-overall-uptime]')).toBeNull();
    expect(text(el, '[data-days-without-failure] .sr-only')).toBe('0 dias');
    expect(text(el, '[data-working] p')).toBe('5 de 6');
    expect(el.querySelector('[data-block]')?.getAttribute('data-level')).toBe('DOWN');
    expect(el.querySelector('[data-component]')?.getAttribute('data-key')).toBe('PAYMENTS');
    const chips = Array.from(el.querySelectorAll('[data-component] app-status-chip'), (c) => c.textContent?.trim());
    expect(chips).toEqual(['Fora do ar', ...Array(5).fill('Funcionando')]);
  });

  it('a slow part also swaps the average for how long it lasts', () => {
    get.mockReturnValue(of(status({ overall: 'DEGRADED' }, { EMAIL: 'SLOW' })));
    const { el } = render();
    expect(text(el, '[data-badge]')).toBe('Lento');
    expect(text(el, '[data-trouble]')).toMatch(/Lento.*Agora.*1 parte com lentidão/);
    expect(text(el, '[data-working] p')).toBe('5 de 6');
    expect(el.querySelector('[data-overall-uptime]')).toBeNull();
  });

  it('says only the days really measured', () => {
    get.mockReturnValue(of(measuredFor(status(), 62)));
    const { el } = render();
    expect(text(el, '[data-overall-uptime] [data-kpi-detail]')).toBe('em 62 dias medidos');
    expect(text(el, '[data-days-without-failure] .sr-only')).toBe('62 dias');
    expect(text(el, '[data-no-incidents]')).toBe('Nenhum problema nos últimos 62 dias.');
    expect(el.querySelector('main')?.textContent).not.toMatch(/últimos 90 dias|em 90 dias/);
  });

  it('still checking after a restart: the history it already has stays on screen', () => {
    get.mockReturnValue(of(measuredFor(status({ overall: 'UNKNOWN' }, every('UNKNOWN')), 62)));
    const { el } = render();
    expect(text(el, '[data-summary-title]')).toBe('Verificando…');
    expect(text(el, '[data-overall-uptime] [data-kpi-value]')).toContain('100%');
    expect(text(el, '[data-overall-uptime] [data-kpi-detail]')).toBe('em 62 dias medidos');
  });

  it('without history: says so, keeps the count and never says there was no problem', () => {
    get.mockReturnValue(of(measuredFor(status(), 0)));
    const { el } = render();
    expect(text(el, '[data-working] p')).toBe('6 de 6');
    expect(text(el, '[data-overall-uptime]')).toContain('Histórico indisponível');
    expect(text(el, '[data-days-without-failure] [data-kpi-value]')).toBe('—');
    expect(text(el, '[data-days-without-failure] [data-kpi-detail]')).toBe('Histórico indisponível');
    expect(text(el, '[data-no-history]')).toBe('Histórico indisponível agora.');
    expect(el.textContent).not.toContain('Nenhum problema');
  });

  it.each(['DOWN', 'SLOW'] as const)('a part %s with no incident listed is missing history', (level) => {
    get.mockReturnValue(of(status({ overall: level === 'DOWN' ? 'OUTAGE' : 'DEGRADED' }, { AUTH: level })));
    const { el } = render();
    expect(el.querySelector('[data-no-history]')).not.toBeNull();
    expect(el.textContent).not.toContain('Nenhum problema');
  });

  it('reads out the whole message, with the affected part, but not the clock', () => {
    get.mockReturnValue(of(status({ overall: 'OUTAGE', since: null }, { PAYMENTS: 'DOWN' })));
    const { el } = render();
    const live = el.querySelector('[aria-live="polite"]')!;
    expect(live.getAttribute('aria-atomic')).toBe('true');
    expect(live.querySelector('[data-summary-title]')).not.toBeNull();
    expect(live.querySelector('[data-summary-body]')?.textContent).toContain('Cobranças e Pix (Asaas)');
    expect(live.querySelector('[data-updated]')).toBeNull();
  });

  it('gives up after 10 s, on the first load and on a later refresh', () => {
    vi.useFakeTimers();
    get.mockReturnValue(NEVER);
    const first = render();
    vi.advanceTimersByTime(10_500);
    first.fixture.detectChanges();
    expect(text(first.el, '[data-summary-title]')).toBe('Não conseguimos verificar agora');
    first.fixture.destroy();

    get.mockReturnValue(of(status()));
    const later = render();
    get.mockReturnValue(NEVER);
    vi.advanceTimersByTime(STATUS_REFRESH_MS + 10_500);
    later.fixture.detectChanges();
    expect(text(later.el, '[data-summary-title]')).toBe('Não conseguimos verificar agora');
    expect(later.el.textContent).not.toContain('Tudo funcionando');
  });

  it('forgets the picked day when the days change, not on a refresh of the same days', () => {
    vi.useFakeTimers();
    const { fixture, el } = render();
    el.querySelector('[data-days]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }));
    fixture.detectChanges();
    get.mockReturnValue(of(status()));
    vi.advanceTimersByTime(STATUS_REFRESH_MS);
    fixture.detectChanges();
    expect(el.querySelector('[data-picked-day]')).not.toBeNull();

    el.querySelector<HTMLButtonElement>('[role="radio"]')!.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-picked-day]')).toBeNull();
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
      /24.*out.*Assinatura de contratos \(Autentique\).*Começou 24\/10 às 11:00.*Fora do ar.*30 min/s,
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
