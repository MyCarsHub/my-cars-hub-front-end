import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
  output,
} from '@angular/core';

import { joinPt } from '../../lists/data-list/data-list-fit';
import { Button } from '../button/button';
import { PageCard } from '../page-card/page-card';
import { createProgress } from '../step-progress/progress';
import { StepProgress } from '../step-progress/step-progress';
import { StickyActionBar } from '../sticky-action-bar/sticky-action-bar';

/** Um aviso do Resumo: "Falta para alugar" e, embaixo, "CNH e endereço". */
export interface FormNote {
  readonly label: string;
  readonly text: string;
}

/** "Chave Pix e taxa". */
export function sentence(items: readonly string[]): string {
  const list = joinPt(items);
  return list.charAt(0).toUpperCase() + list.slice(1);
}

/**
 * O lugar de cada coisa num cadastro ou numa edição do visual novo: a barra de etapas, os cartões de
 * quem usa, o Resumo ao lado no computador (com o que falta e os botões) e a barra de salvar no
 * celular. Mora DENTRO do `<form>`: o botão do Resumo envia, o da barra emite `save`.
 *
 *   <app-form-board [steps]="steps()" [missing]="missing()" saveLabel="Salvar proprietário" …>
 *     <app-page-card title="Dados">…</app-page-card>
 *     <dl summary appKvList flush dense>…</dl>
 *   </app-form-board>
 */
@Component({
  selector: 'app-form-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, PageCard, StepProgress, StickyActionBar],
  host: {
    // `--field-fill`: datas e listas com o fundo dos outros campos.
    class: 'block space-y-stack [--field-fill:var(--color-surface-muted)]',
  },
  template: `
    @if (progress(); as steps) {
      <app-step-progress label="Progresso do cadastro" [progress]="steps" data-testid="create-progress" />
    }
    <!-- pt-3: a barra de etapas zera a margem dela. -->
    <div
      class="grid items-start gap-stack lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_24.5rem]"
      [class.pt-3]="progress()"
    >
      <div class="min-w-0 space-y-stack">
        <ng-content />
        @if (noWayBack()) {
          <!-- Sem voltar na barra do celular, a saída fica no fim dos cartões. -->
          <button type="button" appButton="neutral" full class="lg:hidden!" data-form-skip (click)="cancelled.emit()">
            {{ cancelLabel() }}
          </button>
        }
      </div>

      <aside
        class="hidden lg:sticky lg:block"
        [class]="progress() ? 'lg:top-20' : 'lg:top-4'"
        aria-label="Resumo"
        data-form-summary
      >
        <app-page-card [title]="summaryTitle()">
          <div class="space-y-5 p-4 sm:p-6">
            <ng-content select="[summary]" />
            @for (note of shownNotes(); track note.label) {
              <div data-form-note>
                <p class="text-base text-fg">{{ note.label }}</p>
                <p class="text-base text-pretty text-fg-muted">{{ note.text }}</p>
              </div>
            }
            <div class="space-y-1">
              <button type="submit" appButton full [phase]="saving() ? 'busy' : 'idle'" data-form-save>
                {{ saveLabel() }}
              </button>
              <button
                type="button"
                appButton="neutral"
                full
                class="bg-transparent!"
                data-form-cancel
                (click)="cancelled.emit()"
              >
                {{ cancelLabel() }}
              </button>
            </div>
          </div>
        </app-page-card>
      </aside>
    </div>

    <app-sticky-action-bar
      [ariaLabel]="saveLabel()"
      [backLabel]="noWayBack() ? null : 'Cancelar e voltar'"
      [noWayBack]="noWayBack()"
      [actionLabel]="saving() ? 'Salvando…' : barLabel()"
      [actionDisabled]="saving()"
      (actionClick)="save.emit()"
      (back)="cancelled.emit()"
    >
      <span class="truncate text-sm text-fg-muted">{{ bar().label }}</span>
      <span class="truncate text-base text-fg">{{ bar().text }}</span>
    </app-sticky-action-bar>
  `,
})
export class FormBoard {
  /** Quais cartões já têm o obrigatório; vazio (a edição) = sem barra de etapas. */
  readonly steps = input<readonly boolean[]>([]);
  readonly summaryTitle = input('Resumo');
  /** O que ainda trava o salvar, com o nome que a tela dá a cada campo e na ordem dela. */
  readonly missing = input<readonly string[]>([]);
  readonly missingLabel = input('Falta para salvar');
  readonly notes = input<readonly FormNote[]>([]);
  readonly saveLabel = input.required<string>();
  readonly barLabel = input('Salvar');
  /** As duas linhas da barra do celular quando não falta nada. */
  readonly ready = input.required<FormNote>();
  readonly cancelLabel = input('Cancelar');
  /** Não há para onde voltar (o caminho dos primeiros passos): `cancelLabel` é a única saída. */
  readonly noWayBack = input(false, { transform: booleanAttribute });
  readonly saving = input(false);

  readonly save = output<void>();
  readonly cancelled = output<void>();

  protected readonly progress = computed(() =>
    this.steps().length ? createProgress(this.steps()) : null,
  );

  protected readonly shownNotes = computed<readonly FormNote[]>(() => {
    const text = sentence(this.missing());
    return text ? [{ label: this.missingLabel(), text }, ...this.notes()] : this.notes();
  });

  protected readonly bar = computed<FormNote>(() => {
    const missing = this.missing();
    if (!missing.length) return this.ready();
    const count = missing.length === 1 ? 'Falta 1 campo' : `Faltam ${missing.length} campos`;
    // A lista inteira não cabe na barra: o primeiro campo diz por onde começar; o Resumo diz todos.
    const text = missing.length > 2 ? `${sentence(missing.slice(0, 1))} e mais ${missing.length - 1}` : sentence(missing);
    return { label: count, text };
  });
}
