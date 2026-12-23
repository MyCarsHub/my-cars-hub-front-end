import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** "09:41"; com uma hora ou mais, "1:09:41". */
export function clockText(seconds: number): string {
  const left = Math.max(0, Math.ceil(seconds));
  const two = (n: number): string => String(n).padStart(2, '0');
  const hours = Math.floor(left / 3600);
  const rest = `${two(Math.floor((left % 3600) / 60))}:${two(left % 60)}`;
  return hours > 0 ? `${hours}:${rest}` : rest;
}

/**
 * O tempo que resta, num anel que se esvazia. Quem conta é quem usa: aqui só se desenha o número
 * que chega. O leitor de tela lê quando chega nele, sem ser interrompido a cada segundo.
 */
@Component({
  selector: 'app-countdown-ring',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative grid size-24 shrink-0 place-items-center text-amber-700 dark:text-amber-300',
    role: 'timer',
    'aria-live': 'off',
  },
  template: `
    <svg class="absolute inset-0 -rotate-90" viewBox="0 0 104 104" fill="none" stroke-width="5" aria-hidden="true">
      <circle cx="52" cy="52" r="48" stroke="currentColor" opacity=".18" />
      <circle
        class="transition-[stroke-dashoffset] duration-1000 ease-linear motion-reduce:transition-none"
        cx="52"
        cy="52"
        r="48"
        stroke="currentColor"
        stroke-linecap="round"
        pathLength="100"
        stroke-dasharray="100"
        [style.stroke-dashoffset]="gone()"
      />
    </svg>
    <span class="text-3xl font-light tabular-nums text-fg">{{ text() }}</span>
  `,
})
export class CountdownRing {
  readonly seconds = input.required<number>();
  /** De quanto partiu: é o que diz quanto do anel sobra. */
  readonly total = input.required<number>();

  protected readonly text = computed(() => {
    const left = Math.max(0, Math.ceil(this.seconds()));
    return left < 60 ? String(left) : clockText(left);
  });
  protected readonly gone = computed(() => {
    const total = this.total();
    return total > 0 ? 100 - 100 * Math.min(1, Math.max(0, this.seconds() / total)) : 100;
  });
}
