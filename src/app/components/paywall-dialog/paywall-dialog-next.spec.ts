import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderNext } from '../../services/ui-next.testing';
import { stubMedia } from '../core/bottom-sheet/sheet.testing';
import { PaywallDialog } from './paywall-dialog';

describe('PaywallDialog no visual novo', () => {
  afterEach(() => vi.unstubAllGlobals());

  const render = (inputs: Record<string, unknown>) => {
    // Movimento reduzido: o que fecha, fecha na hora.
    stubMedia('reduce');
    const fixture = renderNext(PaywallDialog, { open: true, ...inputs });
    const root: HTMLElement = fixture.nativeElement;
    const button = (label: string): HTMLButtonElement | undefined =>
      [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
    return { fixture, root, button };
  };
  const escape = (): boolean =>
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));

  it('atraso: no motor da folha, com o valor, uma ação laranja e as três saídas', () => {
    const { fixture, root, button } = render({ reason: 'PAST_DUE', amountDue: 'R$ 79,90' });
    const log: string[] = [];
    fixture.componentInstance.confirmed.subscribe(() => log.push('pagar'));
    fixture.componentInstance.changeCard.subscribe(() => log.push('cartão'));
    fixture.componentInstance.contactSupport.subscribe(() => log.push('suporte'));

    expect(root.querySelector('app-bottom-sheet h2')!.textContent).toBe('Acesso pausado');
    expect(root.querySelector('dd')!.textContent).toBe('R$ 79,90');
    expect(root.querySelectorAll('.bg-primary-500')).toHaveLength(1);
    expect(document.activeElement).toBe(button('Pagar agora'));

    button('Pagar agora')!.click();
    button('Trocar cartão')!.click();
    button('Falar com o suporte')!.click();
    expect(log).toEqual(['pagar', 'cartão', 'suporte']);
  });

  it('bloqueio duro: nem o Esc nem o fundo fecham', () => {
    const { fixture, root, button } = render({ reason: 'TRIAL_EXPIRED' });
    const dismissed = vi.fn();
    fixture.componentInstance.dismissed.subscribe(dismissed);
    escape();
    root.querySelector<HTMLElement>('[aria-hidden="true"]')!.click();
    fixture.detectChanges();
    expect(dismissed).not.toHaveBeenCalled();
    expect(root.querySelector('[inert]')).toBeNull();
    expect(button('Agora não')).toBeUndefined();
    expect(root.querySelectorAll('[data-paywall-plans] li')).toHaveLength(3);
  });

  it('sem bloqueio duro, o Esc dispensa uma vez', () => {
    const { fixture } = render({ reason: 'TRIAL_EXPIRED', hardBlock: false });
    const dismissed = vi.fn();
    fixture.componentInstance.dismissed.subscribe(dismissed);
    escape();
    expect(dismissed).toHaveBeenCalledTimes(1);
  });
});
