import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TOP_RANK, raiseAboveAll } from '../core/bottom-sheet/top-layer';
import { PaywallDialog } from './paywall-dialog';
import type { BlockReason } from '../../types/billing-access.types';
import { provideUiNextOn } from '../../services/ui-next.testing';
import { ScrollLock } from '../core/overlay/scroll-lock.service';
import { PlanIntentService } from '../../services/plan-intent.service';

/**
 * The paywall speaks to two audiences: the OWNER, who can open `/billing`, and everyone
 * else, who cannot and must be told who can. The copy is the contract, so it is asserted on
 * the rendered DOM, per role and per block reason.
 */
describe('PaywallDialog — texto por papel', () => {
  const REASONS: BlockReason[] = [
    'TRIAL_EXPIRED',
    'PAYMENT_FAILED',
    'PAST_DUE',
    'CANCELED',
    'SUBSCRIPTION_CANCELED',
    'NO_SUBSCRIPTION',
  ];

  let fixture: ComponentFixture<PaywallDialog>;

  function render(reason: BlockReason | null, canRegularize?: boolean): HTMLElement {
    fixture = TestBed.createComponent(PaywallDialog);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('reason', reason);
    if (canRegularize !== undefined) fixture.componentRef.setInput('canRegularize', canRegularize);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const title = (el: HTMLElement): string =>
    el.querySelector('#paywall-title')?.textContent?.trim() ?? '';
  const body = (el: HTMLElement): string =>
    el.querySelector('#paywall-body')?.textContent?.trim() ?? '';
  const cta = (el: HTMLElement): HTMLButtonElement | null =>
    el.querySelector<HTMLButtonElement>('[data-paywall-cta]');

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PaywallDialog],
      providers: [provideNoopAnimations()],
    });
  });

  describe('assinatura encerrada sem nada devido', () => {
    function renderOwner(): HTMLElement {
      fixture = TestBed.createComponent(PaywallDialog);
      fixture.componentRef.setInput('open', true);
      fixture.componentRef.setInput('reason', 'SUBSCRIPTION_CANCELED');
      fixture.componentRef.setInput('canRegularize', true);
      fixture.componentRef.setInput('planName', 'Starter');
      fixture.componentRef.setInput('amountDue', 'R$ 79,90');
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    it('diz que foi cancelada e que nada é devido', () => {
      const el = renderOwner();
      expect(title(el)).toBe('Sua assinatura foi cancelada');
      expect(body(el)).toMatch(/não deve nada/i);
    });

    it('nunca fala em fatura não paga nem em valor em aberto', () => {
      const el = renderOwner();
      expect(el.textContent).not.toMatch(/não foi paga|em aberto|acesso pausado/i);
      expect(el.textContent).not.toContain('R$ 79,90');
    });

    it('oferece os planos, não pagamento nem troca de cartão', () => {
      const el = renderOwner();
      expect(cta(el)?.textContent?.trim()).toMatch(/planos/i);
      expect(el.textContent).not.toContain('Trocar cartão');
    });

    it('quem deve continua lendo o texto de hoje', () => {
      const el = render('PAYMENT_FAILED', true);
      expect(title(el)).toBe('Acesso pausado');
      expect(body(el)).toContain('não foi paga');
    });
  });

  it('dono: mantem o texto e o CTA de cada motivo', () => {
    const trial = render('TRIAL_EXPIRED', true);
    expect(title(trial)).toBe('Seu teste grátis terminou');
    expect(body(trial)).toBe(
      'Escolha um plano para continuar. Seus carros, motoristas e aluguéis continuam salvos.',
    );
    expect(cta(trial)?.textContent?.trim()).toBe('Ver planos');

    // Atraso (mockup 07): quem deve vai para o pagamento, não para a grade de planos.
    const pending = render('PAST_DUE', true);
    expect(title(pending)).toBe('Acesso pausado');
    expect(cta(pending)?.textContent?.trim()).toBe('Pagar agora');
    expect(pending.textContent).toContain('Trocar cartão');
    expect(pending.textContent).toContain('Falar com o suporte');

    const none = render('NO_SUBSCRIPTION', true);
    expect(title(none)).toBe('Escolha um plano para começar');
    expect(cta(none)?.textContent?.trim()).toBe('Ver planos');
  });

  it('sem informar o papel, o dialogo e o do dono (nenhum chamador antigo muda)', () => {
    const el = render('CANCELED');
    expect(title(el)).toBe('Sua assinatura foi cancelada');
    expect(cta(el)?.textContent?.trim()).toBe('Ver planos');
  });

  it('quem nao e dono: diz que so o dono regulariza, para QUALQUER motivo, sem mandar assinar', () => {
    for (const reason of [...REASONS, null]) {
      const el = render(reason, false);
      expect(title(el), String(reason)).toBe('Esta empresa está sem plano ativo');
      expect(body(el), String(reason)).toBe(
        'Só o dono da empresa pode regularizar o plano. Fale com ele para voltar a usar o MyCarsHub.',
      );
      const text = el.textContent ?? '';
      expect(text, String(reason)).not.toContain('Ver planos');
      expect(text, String(reason)).not.toMatch(/Assine|Escolha um plano/);
    }
  });

  it('quem nao e dono: o botao so reconhece (acknowledged), nunca emite confirmed', () => {
    const el = render('TRIAL_EXPIRED', false);
    const confirmed: unknown[] = [];
    const acknowledged: unknown[] = [];
    fixture.componentInstance.confirmed.subscribe((v) => confirmed.push(v));
    fixture.componentInstance.acknowledged.subscribe((v) => acknowledged.push(v));
    expect(cta(el)?.textContent?.trim()).toBe('Entendi');
    cta(el)?.click();
    expect(acknowledged).toHaveLength(1);
    expect(confirmed).toHaveLength(0);
  });

  it('dono: o botao emite confirmed (e so ele leva ao billing)', () => {
    const el = render('TRIAL_EXPIRED', true);
    const confirmed: unknown[] = [];
    const acknowledged: unknown[] = [];
    fixture.componentInstance.confirmed.subscribe((v) => confirmed.push(v));
    fixture.componentInstance.acknowledged.subscribe((v) => acknowledged.push(v));
    cta(el)?.click();
    expect(confirmed).toHaveLength(1);
    expect(acknowledged).toHaveLength(0);
  });

  it('continua bloqueio duro para todos: sem "Agora nao" e sem fechar pelo fundo', () => {
    for (const canRegularize of [true, false]) {
      const el = render('TRIAL_EXPIRED', canRegularize);
      expect(el.textContent).not.toContain('Agora não');
      const dismissed: unknown[] = [];
      fixture.componentInstance.dismissed.subscribe((v) => dismissed.push(v));
      el.querySelector<HTMLElement>('[aria-hidden="true"].absolute')?.click();
      expect(dismissed).toHaveLength(0);
    }
  });
  /**
   * Canvas "Onboarding: fluxo revisado (07/12)", OnbFxTestePaywallProp: os planos reais no
   * lugar de "Assine o PRO", com os mesmos preços e carros da landing.
   */
  it('teste vencido: lista Starter, Pro e Scale com carros e preço do mês', () => {
    const el = render('TRIAL_EXPIRED', true);
    const rows = Array.from(el.querySelectorAll('[data-paywall-plans] li')).map((li) =>
      (li.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );
    expect(rows).toEqual([
      'Starter Até 15 carros R$ 79,90 por mês',
      'Pro Até 25 carros R$ 149,90 por mês',
      'Scale Até 90 carros R$ 299,00 por mês',
    ]);
    expect(el.textContent).not.toContain('PRO');
  });

  it('a lista de planos é só do teste vencido do dono', () => {
    expect(render('TRIAL_EXPIRED', false).querySelector('[data-paywall-plans]')).toBeNull();
    expect(render('PAST_DUE', true).querySelector('[data-paywall-plans]')).toBeNull();
    expect(render('CANCELED', true).querySelector('[data-paywall-plans]')).toBeNull();
  });
});

/**
 * Canvas 7d: o plano escolhido na landing ganha "Sua escolha". Vem do armazenamento da
 * intenção (`PlanIntentService`), lido sem apagar; sem intenção, nada é marcado.
 */
describe('PaywallDialog — "Sua escolha" no teste vencido', () => {
  function render(intent: string | null, reason: BlockReason = 'TRIAL_EXPIRED'): HTMLElement {
    const peek = vi.fn(() => intent);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PaywallDialog],
      providers: [provideNoopAnimations(), { provide: PlanIntentService, useValue: { peek } }],
    });
    const fixture = TestBed.createComponent(PaywallDialog);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('reason', reason);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function markedRow(el: HTMLElement): string | null {
    const chip = el.querySelector('[data-paywall-choice]');
    if (!chip) return null;
    expect(chip.textContent?.trim()).toBe('Sua escolha');
    return (chip.closest('li')?.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  it('marca a linha do plano escolhido na landing', () => {
    expect(markedRow(render('PRO'))).toMatch(/^Pro Sua escolha/);
    expect(render('PRO').querySelectorAll('[data-paywall-choice]')).toHaveLength(1);
  });

  it('vale para qualquer plano pago', () => {
    expect(markedRow(render('SCALE'))).toMatch(/^Scale Sua escolha/);
  });

  it('sem intenção guardada, nenhuma linha é marcada', () => {
    expect(markedRow(render(null))).toBeNull();
  });

  it('fora do teste vencido não há lista nem marca', () => {
    expect(markedRow(render('PRO', 'PAST_DUE'))).toBeNull();
  });
});

describe('PaywallDialog — por cima de uma folha aberta', () => {
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  let raised: number;
  let fixture: ComponentFixture<PaywallDialog>;

  function render(next = true): HTMLElement {
    if (next) {
      document.documentElement.classList.add('ui-next');
      TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
    }
    fixture = TestBed.createComponent(PaywallDialog);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('reason', 'TRIAL_EXPIRED');
    fixture.detectChanges();
    TestBed.tick();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideNoopAnimations()] });
    raised = 0;
    proto['showPopover'] = () => raised++;
    proto['hidePopover'] = () => undefined;
  });
  afterEach(() => {
    delete proto['showPopover'];
    delete proto['hidePopover'];
    document.documentElement.classList.remove('ui-next');
  });

  it('visual novo: sobe para a camada do topo e avisa a pilha de folhas pela trava', () => {
    const el = render();
    const locks = TestBed.inject(ScrollLock).count;
    expect(el.querySelector('[data-testid="bottom-sheet"]')?.getAttribute('popover')).toBe('manual');
    expect(raised).toBeGreaterThan(0);
    expect(locks()).toBe(1);

    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    TestBed.tick();
    expect(locks()).toBe(0);
  });

  /** Outra camada do topo acaba de abrir. */
  const opens = (layer: HTMLElement) => {
    document.body.append(layer);
    layer.dispatchEvent(Object.assign(new Event('toggle'), { newState: 'open' }));
    layer.remove();
  };

  it('uma folha que abre depois do bloqueio não o esconde: ele sobe de novo', () => {
    render();
    const before = raised;
    opens(document.createElement('div'));
    expect(raised).toBe(before + 1);

    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    TestBed.tick();
    opens(document.createElement('div'));
    expect(raised).toBe(before + 1);
  });

  it('o aviso continua por cima: o bloqueio não disputa com ele', () => {
    render();
    const toast = document.createElement('div');
    document.body.append(toast);
    raiseAboveAll(toast, TOP_RANK.toast);
    const before = raised;
    opens(toast);
    expect(raised).toBe(before);
  });

  it('visual de hoje: nada muda', () => {
    const el = render(false);
    expect(el.querySelector('[role="dialog"]')?.hasAttribute('popover')).toBe(false);
    expect(raised).toBe(0);
    expect(TestBed.inject(ScrollLock).count()).toBe(0);
  });
});
