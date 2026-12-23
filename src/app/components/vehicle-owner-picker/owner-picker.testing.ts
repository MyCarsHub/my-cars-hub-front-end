import { ComponentFixture } from '@angular/core/testing';

const TRIGGER = '[data-testid="veiculo-owner-select"]';

/**
 * Teste: o seletor de proprietário nos dois visuais (o `<select>` de hoje e o `app-search-select`
 * do visual novo), para o mesmo spec provar os dois sem saber qual está na tela.
 */
export function ownerSelect(fixture: ComponentFixture<unknown>) {
  const host = fixture.nativeElement as HTMLElement;
  const native = () => host.querySelector<HTMLSelectElement>('select[data-owner-select]');
  const trigger = () => {
    const button = host.querySelector<HTMLButtonElement>(TRIGGER);
    if (!button) throw new Error('o seletor de proprietário não está na tela');
    return button;
  };
  const toggle = () => {
    trigger().click();
    fixture.detectChanges();
  };
  /** As linhas da lista: na página, no computador, ou na folha, que mora fora do componente. */
  const rows = () =>
    Array.from(document.querySelectorAll<HTMLElement>('[role="option"][data-testid^="veiculo-owner-select-"]'));
  const idOf = (row: HTMLElement) => row.dataset['testid']!.replace('veiculo-owner-select-', '');

  function inList<T>(read: () => T): T {
    toggle();
    const found = read();
    toggle();
    return found;
  }

  return {
    /** O texto de cada opção, com os espaços normalizados. */
    labels: (): string[] => {
      const select = native();
      const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      return select ? Array.from(select.options).map(text) : inList(() => rows().map((row) => Array.from(row.querySelectorAll('.ss-rt > *')).map(text).join(' ')));
    },
    value: (): string => {
      const select = native();
      if (select) return select.value;
      return inList(() => {
        const row = rows().find((r) => r.getAttribute('aria-selected') === 'true');
        return row ? idOf(row) : '';
      });
    },
    disabled: (): boolean => (native() ?? trigger()).disabled,
    pick: (id: string): void => {
      const select = native();
      if (select) {
        select.value = id;
        select.dispatchEvent(new Event('change'));
      } else {
        toggle();
        rows().find((r) => idOf(r) === id)!.click();
      }
      fixture.detectChanges();
    },
  };
}

/** Teste: o rádio nativo de "Em nome de quem está o documento?" nos dois visuais. */
export function ownerRadio(host: HTMLElement, option: 'COMPANY' | 'THIRD_PARTY'): HTMLInputElement {
  return host.querySelector<HTMLInputElement>(
    `[data-owner-option="${option}"] input, [data-testid="document-owner-${option}"] input`,
  )!;
}
