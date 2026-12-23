import { describe, expect, it } from 'vitest';

import { renderNext } from '../../services/ui-next.testing';
import { AccessRow } from './access-row';
import { SwitchRow } from './switch-row';

describe('AccessRow', () => {
  const mount = (inputs: Record<string, unknown> = {}) => {
    const f = renderNext(AccessRow, { icon: 'file', label: 'Cobranças', ...inputs });
    const root = f.nativeElement as HTMLElement;
    return {
      f,
      root,
      radios: () => Array.from(root.querySelectorAll<HTMLElement>('[role="radio"]')),
    };
  };

  it('fechada diz o acesso; aberta mostra as três escolhas, com o nome da área no grupo', () => {
    const { f, root, radios } = mount({ value: 'VIEW' });
    const head = root.querySelector('button')!;
    expect(root.querySelector('[data-testid="access-state"]')!.textContent).toBe('Só vê');
    expect(radios()).toHaveLength(0);
    head.click();
    f.detectChanges();
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(radios().map((r) => r.textContent!.trim())).toEqual(['Não vê', 'Só vê', 'Pode mexer']);
    const name = root.querySelector('[role="radiogroup"]')!.getAttribute('aria-labelledby');
    expect(root.querySelector(`#${name}`)!.textContent).toBe('Cobranças');
  });

  it('escolher muda o valor e o texto da linha', () => {
    const { f, root, radios } = mount({ expanded: true });
    radios()[2].click();
    f.detectChanges();
    expect(f.componentInstance.value()).toBe('EDIT');
    expect(root.querySelector('[data-testid="access-state"]')!.textContent).toBe('Pode mexer');
  });

  it('o que só se lê não oferece "Pode mexer"', () => {
    const { radios } = mount({ expanded: true, canEdit: false });
    expect(radios()).toHaveLength(2);
  });
});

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
