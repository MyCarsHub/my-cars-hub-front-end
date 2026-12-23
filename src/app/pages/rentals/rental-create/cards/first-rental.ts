import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { StatusChip } from '../../../../components/core/status-chip/status-chip';
import { OnboardingPathBar } from '../../../../components/onboarding-path/onboarding-path-bar';
import {
  ONBOARDING_STEPS,
  onboardingStepLabel,
  onboardingStepText,
} from '../../../../components/onboarding-path/onboarding-path';
import { MissingRow } from '../create-summary';

/** `?ativacao=1`: the onboarding path's "Criar aluguel" (prancha OnbAluguelCurto, 15/12). */
export const FIRST_RENTAL_PARAM = 'ativacao';

/**
 * Cards that wait in "Mais opções" on the 1st rental: Contrato, Como cobrar, Observações (the
 * 0-based indexes of `CREATE_CARDS`). They have no blank required field: each already opens on
 * the company's default (contract template, Pix connection, no notes). Caução and Condições de
 * pagamento stay open because today's rules ask for an answer there (caução 0, late fine, km).
 */
export const FIRST_RENTAL_FOLDED: ReadonlySet<number> = new Set([5, 6, 7]);

/** "Falta 1" / "Faltam 2". */
export function faltamLabel(n: number): string {
  return n === 1 ? 'Falta 1' : `Faltam ${n}`;
}

/** "Período, Caução e Observações": every card that still misses something. */
export function missingNames(rows: readonly MissingRow[]): string {
  const names = rows.map((m) => m.name);
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

/** The "Passo 4 de 4" bar on top of the 1st rental. */
@Component({
  selector: 'app-rc-first-path',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OnboardingPathBar],
  host: { class: 'block' },
  template: `
    <app-onboarding-path-bar
      data-testid="rental-first-path"
      [step]="4"
      [leading]="leading"
      [trailing]="trailing"
      label="Primeiros passos"
      [valueText]="text"
    />
  `,
})
export class RcFirstPath {
  protected readonly leading = onboardingStepLabel(4);
  protected readonly trailing = ONBOARDING_STEPS[3];
  protected readonly text = onboardingStepText(4);
}

/** The closed "Mais opções" card of the 1st rental. */
@Component({
  selector: 'app-rc-more-options',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatusChip],
  template: `
    <section class="rc-card" aria-labelledby="rc-more" data-testid="rental-more-options">
      <div class="rc-ch mo-head">
        <h2 class="mo-title" id="rc-more">Mais opções</h2>
        <app-status-chip tone="neutral">Opcional</app-status-chip>
      </div>
      <div class="rc-cb">
        <p class="mo-tx">Contrato, como cobrar e observações. Já vêm no padrão da empresa.</p>
        <button type="button" class="mo-btn" aria-expanded="false" data-testid="rental-more-open" (click)="open.emit()">
          Abrir
        </button>
      </div>
    </section>
  `,
  styles: `
    .mo-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .mo-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; color: var(--color-fg-body); }
    .mo-tx { margin: 0; font-size: 14px; line-height: 20px; color: var(--color-fg-subtle); }
    .mo-btn {
      display: flex; align-items: center; justify-content: center; width: 100%; min-height: 48px; border: 0;
      border-radius: 12px; background: var(--color-canvas); color: var(--color-fg); font: inherit; font-size: 16px;
      font-weight: 600; cursor: pointer;
    }
    :host-context(.ui-next) .mo-title { font-size: var(--text-xl); line-height: 28px; font-weight: 400; letter-spacing: -0.02em; color: var(--color-fg); }
    :host-context(.ui-next) .mo-tx { font-size: var(--text-base); line-height: 24px; color: var(--color-fg-muted); }
    :host-context(.ui-next) .mo-btn { border-radius: var(--radius-button); background: var(--color-surface-strong); font-weight: 400; }
    .mo-btn:focus-visible { outline: 2px solid var(--color-primary-400); outline-offset: 2px; }
  `,
})
export class RcMoreOptions {
  readonly open = output<void>();
}

/**
 * The bar held to the bottom on the phone (< 1024px) on the 1st rental: how many cards are
 * missing, which ones, and "Criar aluguel". Tapping the text goes to the first missing card. A
 * spacer of the same height keeps the end of the page above the bar. Desktop: nothing.
 */
@Component({
  selector: 'app-rc-missing-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block lg:hidden' },
  template: `
    <div class="mb-space" aria-hidden="true"></div>
    <div class="mb-bar" data-testid="rental-missing-bar">
      @if (first(); as f) {
        <button type="button" class="mb-tx" (click)="go.emit(f.card)" data-testid="rental-missing-go">
          <b>{{ label() }}</b>
          <span>{{ names() }}</span>
        </button>
      } @else {
        <p class="mb-tx mb-ready"><b>Tudo pronto</b><span>Confira e crie o aluguel.</span></p>
      }
      <button type="button" class="mb-btn" [disabled]="busy()" (click)="create.emit()" data-testid="rental-missing-create">
        {{ busy() ? 'Conferindo…' : 'Criar aluguel' }}
      </button>
    </div>
  `,
  styles: `
    .mb-space { height: calc(88px + env(safe-area-inset-bottom)); }
    .mb-bar {
      position: fixed; left: 0; right: 0; bottom: 0; z-index: 30; display: flex; align-items: center; gap: 12px;
      padding: 12px 16px calc(12px + env(safe-area-inset-bottom)); background: var(--color-surface);
      box-shadow: 0 -8px 24px rgb(0 0 0 / 0.12);
    }
    .mb-tx {
      flex: 1; min-width: 0; min-height: 44px; display: flex; flex-direction: column; justify-content: center;
      margin: 0; padding: 0; border: 0; background: transparent; font: inherit; text-align: left; cursor: pointer;
    }
    .mb-ready { cursor: default; }
    .mb-tx b { font-size: 16px; line-height: 22px; font-weight: 700; color: var(--color-fg); }
    .mb-tx span { font-size: 14px; line-height: 20px; color: var(--color-fg-subtle); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .mb-btn {
      flex-shrink: 0; min-height: 48px; padding: 0 20px; border: 0; border-radius: 12px;
      background: var(--color-primary-500); color: var(--color-white); font: inherit; font-size: 16px; font-weight: 600; cursor: pointer;
    }
    .mb-btn:disabled { opacity: 0.6; cursor: progress; }
    .mb-tx:focus-visible, .mb-btn:focus-visible { outline: 2px solid var(--color-primary-400); outline-offset: 2px; }
  `,
})
export class RcMissingBar {
  readonly missing = input<readonly MissingRow[]>([]);
  readonly busy = input(false);

  readonly create = output<void>();
  readonly go = output<number>();

  protected readonly first = computed(() => this.missing()[0] ?? null);
  protected readonly label = computed(() => faltamLabel(this.missing().length));
  protected readonly names = computed(() => missingNames(this.missing()));
}
