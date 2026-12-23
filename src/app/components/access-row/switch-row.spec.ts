import { describe, expect, it } from 'vitest';

import { renderNext } from '../../services/ui-next.testing';
import { SwitchRow } from './switch-row';

describe('SwitchRow', () => {
  it('liga e desliga, com nome e apoio ligados à chave', () => {
    const f = renderNext(SwitchRow, { label: 'Excluir registros', hint: 'Apaga de vez.' });
    const root = f.nativeElement as HTMLElement;
    const key = root.querySelector('[role="switch"]') as HTMLButtonElement;
    const text = (attr: string) => root.querySelector(`#${key.getAttribute(attr)}`)!.textContent;
    expect(text('aria-labelledby')).toBe('Excluir registros');
    expect(text('aria-describedby')).toBe('Apaga de vez.');
    key.click();
    f.detectChanges();
    expect(f.componentInstance.checked()).toBe(true);
    expect(key.getAttribute('aria-checked')).toBe('true');
  });

  it('desativada não muda', () => {
    const f = renderNext(SwitchRow, { label: 'Excluir registros', disabled: true });
    (f.nativeElement.querySelector('[role="switch"]') as HTMLButtonElement).click();
    expect(f.componentInstance.checked()).toBe(false);
  });
});
