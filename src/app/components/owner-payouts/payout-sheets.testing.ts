/** O que os testes das folhas de repasse fazem como a pessoa: o valor, o dia e o botão ocupado. */

function control(sel: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(sel);
  if (!el) throw new Error(`Não está na tela: ${sel}`);
  return el;
}

/** Travado: o botão ocupado guarda o foco e diz `aria-disabled`. */
export function locked(button: HTMLButtonElement): boolean {
  return button.disabled || button.getAttribute('aria-disabled') === 'true';
}

/** O campo do valor. */
export function amountField(): HTMLInputElement {
  return control('[data-amount-box]') as HTMLInputElement;
}

/**
 * Escolhe o dia como a pessoa faz: "Outro dia", o dia no calendário e "Usar". Devolve `false` quando o
 * calendário não deixa usar aquele dia.
 */
export function pickDay(day: string, render: () => void): boolean {
  control('[data-testid="day-other"]').click();
  render();
  const cell = control(`app-day-choice [data-day="${day}"]`);
  if (cell.getAttribute('aria-disabled') === 'true') return false;
  cell.click();
  render();
  control('[data-testid="day-use"]').click();
  render();
  return true;
}
