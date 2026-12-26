import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openListPage } from '../../../components/lists/list-page.testing';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { ImpersonationService } from '../../../services/impersonation.service';
import { NotificationFeedService } from '../../../services/notification-feed.service';
import { NotificationService } from '../../../services/notification.service';
import { SessionService } from '../../../services/session.service';
import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { FineLookupBlock } from './fine-lookup-block';
import { lookupSettings, lookupUsage } from './fine-lookup.testing';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

const NONE = { frequency: 'NONE', effectiveFrequency: 'NONE' } as const;
const OFF = lookupSettings({ ...NONE, manualCapCents: 7300 });
const ON = lookupSettings({ dayOfMonth: 28, nextRunDate: '2026-12-28' });

describe('a busca automática na página Multas (FineLookupBlock)', () => {
  let role: string;
  let support: boolean;
  let get: () => Observable<FineLookupSettings>;
  const update = vi.fn();
  const toasts = { success: vi.fn(), error: vi.fn(), push: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    role = 'OWNER';
    support = false;
    get = () => of(OFF);
    update.mockImplementation(() => of(ON));
  });
  afterEach(() => TestBed.resetTestingModule());

  async function open(url = '/lista') {
    const session = { getCompanyRoleFromToken: () => role, getItem: () => 'c-1', setItem: vi.fn(), removeItem: vi.fn(), clears: 0 };
    const page = await openListPage(FineLookupBlock, url, [
      { provide: FineLookupSettingsService, useValue: { get: () => get(), update } },
      { provide: FineLookupService, useValue: { usage: () => of(lookupUsage()) } },
      { provide: SessionService, useValue: session },
      { provide: ImpersonationService, useValue: { active: signal(support) } },
      { provide: NotificationService, useValue: toasts },
      { provide: NotificationFeedService, useValue: { refreshUnreadCount: () => of({ count: 0 }), unread: signal(0) } },
    ]);
    const all = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
    const press = async (sel: string) => {
      const target = all(sel)[0];
      expect(target, sel).toBeTruthy();
      target.click();
      await page.settle();
    };
    const menu = async () => {
      page.el.querySelector<HTMLElement>('app-actions-menu button')!.click();
      await page.settle();
      return all('[role="menuitem"]').map((item) => item.textContent!.trim());
    };
    return { ...page, all, press, menu };
  }

  it('lendo guarda o lugar, sem botão; a leitura que falha vira linha com "Tentar de novo"', async () => {
    get = () => new Subject();
    const { el } = await open();
    expect(el.querySelector('[data-lookup-loading]')).not.toBeNull();
    expect(el.querySelector('button')).toBeNull();

    TestBed.resetTestingModule();
    get = () => throwError(() => new Error('500'));
    const failed = await open();
    expect(failed.el.querySelector('[data-lookup-line="failed"]')).not.toBeNull();
    expect(failed.el.textContent).not.toMatch(/Ligada|Desligada/);
    get = () => of(OFF);
    [...failed.el.querySelectorAll('button')].find((b) => b.textContent!.includes('Tentar de novo'))!.click();
    await failed.settle();
    expect(failed.el.querySelector('[data-lookup-offer]')).not.toBeNull();
  });

  it('o dono vê o total do servidor com a conta por veículo, e uma ação laranja só', async () => {
    const { el } = await open();
    expect(el.querySelector('[data-lookup-price]')!.textContent!.replace(/\s+/g, ' ')).toMatch(/R\$ 64,32 ?por mês/);
    expect(el.querySelector('[data-lookup-math]')!.textContent).toMatch(/5,36 por veículo × 12 veículos/);
    expect(el.querySelectorAll('.bg-primary-500, [class*="bg-primary"]')).toHaveLength(1);
    expect(el.textContent).not.toMatch(/·|SERPRO|todas as multas/i);
  });

  it('sem o total do servidor fica o preço por veículo, nunca uma conta daqui', async () => {
    get = () => of({ ...OFF, estimatedMonthlyCents: undefined } as unknown as FineLookupSettings);
    const { el } = await open();
    const price = el.querySelector('[data-lookup-price]')!.textContent!.replace(/\s+/g, ' ');
    expect(price).toContain('5,36');
    expect(price).toContain('por veículo');
    expect(el.textContent).not.toContain('64,32');
  });

  it('o gerente vê que está desligada, sem botão de ligar, nem pelo endereço', async () => {
    role = 'MANAGER';
    const { el, all, router } = await open('/lista?buscar=ligar');
    expect(el.querySelector('[data-lookup-line="manager"]')!.textContent).toContain('Só o dono da conta pode ligar');
    expect(el.querySelector('[data-lookup-turn-on-open]')).toBeNull();
    expect(all('[data-step]')).toHaveLength(0);
    expect(router.url).toBe('/lista');
  });

  it('?buscar=ligar abre a escolha para o dono e sai do endereço, sem mexer nos filtros', async () => {
    const { all, router } = await open('/lista?buscar=ligar&status=PENDING');
    expect(all('[data-step="choose"]')).toHaveLength(1);
    expect(router.url).toBe('/lista?status=PENDING');
    expect(update).not.toHaveBeenCalled();
  });

  it.each([
    ['já ligada', ON],
    ['indisponível', lookupSettings({ ...NONE, paidFrequenciesAvailable: false, unavailableReason: 'PAST_DUE' })],
  ])('?buscar=ligar com a busca %s não abre nada', async (_name, settings) => {
    get = () => of(settings);
    const { all, router } = await open('/lista?buscar=ligar');
    expect(all('[data-step]')).toHaveLength(0);
    expect(router.url).toBe('/lista');
  });

  it('do bloco à cena: escolher, ver preço, veículos e total, confirmar uma vez', async () => {
    const answer = new Subject<FineLookupSettings>();
    update.mockImplementation(() => answer);
    const { el, all, press, settle } = await open();
    await press('[data-lookup-turn-on-open]');
    await press('[data-lookup-next]');
    expect(update).not.toHaveBeenCalled();
    expect(all('[data-lookup-amount]')[0].textContent).toContain('64,32');
    expect(all('[data-lookup-math]').at(-1)!.textContent).toMatch(/5,36.*12 veículos/);
    await press('[data-lookup-confirm]');
    all('[data-lookup-confirm]')[0].click();
    expect(update).toHaveBeenCalledTimes(1);
    expect(all('[data-painted-close]')[0].getAttribute('aria-disabled')).toBe('true');
    answer.next(ON);
    answer.complete();
    await settle();
    expect(el.querySelector('[data-lookup-line="on"]')).not.toBeNull();
    await vi.waitFor(async () => {
      await settle();
      expect(all('[data-lookup-on-scene]')).toHaveLength(1);
    }, 3000);
    expect(all('[data-lookup-first]')[0].textContent).toMatch(/28/);
  });

  it('5xx e releitura que não responde: não afirma nada sobre cobrança e só deixa conferir', async () => {
    update.mockImplementation(() => throwError(() => new HttpErrorResponse({ status: 503 })));
    const { all, press } = await open();
    await press('[data-lookup-turn-on-open]');
    await press('[data-lookup-next]');
    let reads = 0;
    get = () => (reads++ ? throwError(() => new HttpErrorResponse({ status: 0 })) : of(OFF));
    await press('[data-lookup-confirm]');
    expect(all('[data-lookup-trouble]')[0].textContent).not.toMatch(/cobrad/i);
    expect(all('[data-lookup-confirm]')).toHaveLength(0);
    get = () => of(OFF);
    await press('[data-lookup-check]');
    expect(all('[data-lookup-trouble]')[0].textContent).not.toMatch(/cobrad/i);
    expect(all('[data-lookup-confirm]')).toHaveLength(0);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('fechar sem saber se ligou relê a situação: a página não fica com a de antes', async () => {
    update.mockImplementation(() => throwError(() => new HttpErrorResponse({ status: 504 })));
    const { el, all, press, settle } = await open();
    await press('[data-lookup-turn-on-open]');
    await press('[data-lookup-next]');
    await press('[data-lookup-confirm]');
    expect(all('[data-lookup-check]')).toHaveLength(1);
    get = () => of(ON);
    await press('[data-painted-close]');
    await vi.waitFor(async () => {
      await settle();
      expect(el.querySelector('[data-lookup-line="on"]')).not.toBeNull();
    }, 3000);
  });

  it('na sessão de suporte não há controle do dono, nem pelo endereço', async () => {
    support = true;
    const off = await open('/lista?buscar=ligar');
    expect(off.el.querySelector('[data-lookup-line="manager"]')).not.toBeNull();
    expect(off.all('[data-step], [data-lookup-turn-on-open]')).toHaveLength(0);
    TestBed.resetTestingModule();
    get = () => of(ON);
    const on = await open();
    expect(await on.menu()).toEqual(['Ver buscas do mês']);
  });

  it('desligar manda o limite de agora, não o de quando a página abriu', async () => {
    get = () => of(ON);
    update.mockImplementation(() => of(OFF));
    const { menu, press, all, settle } = await open();
    await menu();
    await press('[data-lookup-off]');
    get = () => of({ ...ON, manualCapCents: 12000 });
    all('[role="alertdialog"] button, [role="dialog"] button').find((b) => b.textContent!.trim() === 'Desligar')!.click();
    await settle();
    expect(update).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ frequency: 'NONE', manualCapCents: 12000 }), expect.anything());
  });

  it('ligada: tudo o que se fazia continua no menu, e desligar pergunta antes', async () => {
    get = () => of(ON);
    update.mockImplementation(() => of(OFF));
    const { el, menu, press, all, settle } = await open();
    expect(el.querySelector('[data-lookup-date]')!.textContent).toMatch(/28.*dez/s);
    expect(await menu()).toEqual([
      'Mudar frequência ou dia',
      'Ver buscas do mês',
      'Limite do Buscar agora',
      'Desligar busca automática',
    ]);
    await press('[data-lookup-off]');
    expect(update).not.toHaveBeenCalled();
    all('[role="alertdialog"] button, [role="dialog"] button').find((b) => b.textContent!.trim() === 'Desligar')!.click();
    await settle();
    expect(update).toHaveBeenCalledExactlyOnceWith(
      { frequency: 'NONE', manualCapCents: ON.manualCapCents, dayOfMonth: null, weekday: null },
      expect.anything(),
    );
    expect(toasts.success).toHaveBeenCalledWith('Busca automática desligada.');
    expect(el.querySelector('[data-lookup-offer]')).not.toBeNull();
  });

  it('na linha, o número de multas novas não gruda na palavra', async () => {
    get = () => of(ON);
    const { el } = await open();
    expect(el.textContent).toMatch(/\d multas? novas? em /);
  });

  it('o gerente, com ela ligada, lê e não muda', async () => {
    role = 'MANAGER';
    get = () => of(ON);
    const { menu } = await open();
    expect(await menu()).toEqual(['Ver buscas do mês']);
  });

  it('com o Buscador desligado na plataforma, nada aparece', async () => {
    get = () => of(lookupSettings({ ...NONE, lookupEnabled: false }));
    const { el } = await open();
    expect(el.classList).toContain('hidden');
    expect(el.textContent!.trim()).toBe('');
  });
});
