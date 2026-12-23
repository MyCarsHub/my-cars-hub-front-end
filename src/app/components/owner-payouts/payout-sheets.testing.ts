/** As folhas de repasse têm dois desenhos (o de hoje e o novo) e uma regra só: o mesmo teste nos dois. */

function control(sel: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(sel);
  if (!el) throw new Error(`Não está na tela: ${sel}`);
  return el;
}

/** Travado: `disabled` hoje; no visual novo o botão ocupado guarda o foco e diz `aria-disabled`. */
export function locked(button: HTMLButtonElement): boolean {
  return button.disabled || button.getAttribute('aria-disabled') === 'true';
}

/** O campo do valor em cada desenho. */
export function amountField(next: boolean, today = '[data-mark-amount]'): HTMLInputElement {
  return control(next ? '[data-amount-box]' : today) as HTMLInputElement;
}

/**
 * Escolhe o dia como a pessoa faz: digita no campo de hoje; no novo, "Outro dia", o dia no calendário
 * e "Usar". Devolve `false` quando o calendário não deixa usar aquele dia.
 */
export function pickDay(next: boolean, day: string, render: () => void, today = '[data-mark-date]'): boolean {
  if (!next) {
    const input = control(today) as HTMLInputElement;
    input.value = day;
    input.dispatchEvent(new Event('input'));
    render();
    return true;
  }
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
