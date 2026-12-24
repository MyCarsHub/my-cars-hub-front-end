import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { Button } from '../../../components/core/button/button';
import { FormNote, sentence } from '../../../components/core/form-board/form-board';
import { Icon } from '../../../components/core/icon/icon';
import { StickyActionBar } from '../../../components/core/sticky-action-bar/sticky-action-bar';

/**
 * O fim da página: o total ao lado de "Voltar" e "Salvar alterações" no computador, e a barra de
 * baixo com os mesmos números no celular e no tablet. Dentro do `<form>`: o botão do computador
 * envia, o da barra emite `save`. Um aluguel só de leitura fica sem a ação.
 */
@Component({
  selector: 'app-rf-end',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, StickyActionBar],
  host: { class: 'contents' },
  template: `
    @if (!readOnly()) {
      @for (line of toFix(); track $index) {
        <p class="text-base text-pretty text-fg-muted lg:text-right" data-testid="rental-to-fix">{{ line }}</p>
      }
    }
    @if (problems(); as count) {
      <p class="text-base text-rose-700 dark:text-rose-300 lg:text-right" role="status" data-testid="preflight-blocked">
        {{ blockedText(count) }}
      </p>
    }
    <div
      class="hidden items-center justify-between gap-6 rounded-card bg-surface p-6 lg:flex"
      data-testid="rental-form-end"
    >
      <div class="min-w-0">
        <p class="text-base text-fg-muted">{{ caption() }}</p>
        <p class="text-2xl whitespace-nowrap text-fg tabular-nums" data-testid="rental-total">{{ total() }}</p>
      </div>
      <div class="flex flex-none gap-3">
        <button type="button" appButton="neutral" class="px-7" data-testid="rental-back" (click)="back.emit()">
          {{ editing() ? 'Voltar' : 'Cancelar' }}
        </button>
        @if (!readOnly()) {
          <button
            type="submit"
            appButton
            class="px-7"
            data-testid="rental-save"
            [phase]="busy() ? 'busy' : 'idle'"
            [disabled]="problems() > 0"
          >
            <app-icon name="check" [size]="20" /> {{ editing() ? 'Salvar alterações' : 'Criar aluguel' }}
          </button>
        }
      </div>
    </div>

    <app-sticky-action-bar
      data-testid="rental-bar"
      [ariaLabel]="editing() ? 'Salvar alterações' : 'Criar aluguel'"
      [backLabel]="editing() ? 'Voltar para o aluguel' : 'Cancelar e voltar'"
      [actionLabel]="barLabel()"
      [actionDisabled]="busy() || problems() > 0"
      (actionClick)="save.emit()"
      (back)="back.emit()"
    >
      <span class="truncate text-sm text-fg-muted">{{ bar().label }}</span>
      <span class="truncate text-base text-fg tabular-nums">{{ bar().text }}</span>
    </app-sticky-action-bar>
  `,
})
export class FormEnd {
  readonly editing = input(false);
  readonly readOnly = input(false);
  readonly busy = input(false);
  /** O que o servidor recusaria agora: impede salvar. */
  readonly problems = input(0);
  /** Os campos vazios e os errados, e as frases inteiras com os nomes deles. */
  readonly missing = input<readonly string[]>([]);
  readonly wrong = input<readonly string[]>([]);
  readonly toFix = input<readonly string[]>([]);
  /** O que o servidor recusa sem campo na página. */
  readonly refused = input<readonly string[]>([]);
  /** "Total previsto, 29 semanas" / "29 semanas". */
  readonly caption = input.required<string>();
  readonly periods = input.required<string>();
  readonly total = input.required<string>();

  readonly save = output<void>();
  readonly back = output<void>();

  protected readonly bar = computed<FormNote>(() => {
    const [missing, wrong, problems] = [this.missing(), this.wrong(), this.problems()];
    const verb = this.editing() ? 'salvar' : 'criar';
    if (!this.readOnly()) {
      if (missing.length) {
        return { label: missing.length === 1 ? 'Falta 1 campo' : `Faltam ${missing.length} campos`, text: sentence(missing) };
      }
      if (wrong.length) return { label: `Confira para ${verb}`, text: sentence(wrong) };
      if (problems) return { label: `Corrija para ${verb}`, text: this.refusedText(problems) };
    }
    return { label: this.periods(), text: this.total() };
  });

  private refusedText(problems: number): string {
    const [first, ...others] = this.refused();
    if (!first) return problems === 1 ? '1 problema' : `${problems} problemas`;
    return others.length ? `${first} e mais ${others.length}` : first;
  }

  protected readonly barLabel = computed(() => {
    if (this.readOnly()) return null;
    if (this.editing()) return this.busy() ? 'Salvando…' : 'Salvar';
    return this.busy() ? 'Conferindo…' : 'Criar';
  });

  protected blockedText(count: number): string {
    return count === 1
      ? 'Corrija 1 problema apontado acima para continuar.'
      : `Corrija os ${count} problemas apontados acima para continuar.`;
  }
}
