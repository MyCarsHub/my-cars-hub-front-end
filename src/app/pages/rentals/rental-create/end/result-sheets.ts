import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { IconRow } from '../../../../components/core/icon-row/icon-row';
import { ResultSheet } from '../../../../components/core/result-sheet/result-sheet';
import { CreatedSteps } from './created-steps';

/** Onde a internet caiu: ao conferir (nada foi criado) ou ao criar (não dá para saber). */
export type OfflineStage = 'check' | 'create';

export interface SavedLine {
  readonly title: string;
  readonly detail: string;
}

/** "Aluguel criado" do visual novo (prancha LuxoCriado). Fechar também abre o aluguel, como hoje. */
@Component({
  selector: 'app-rc-created-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ResultSheet],
  template: `
    <app-result-sheet
      kind="success"
      lead="Aluguel criado"
      data-testid="created-sheet"
      [title]="model().title"
      [message]="model().message"
      [photo]="photo()"
      [photoAlt]="photoAlt()"
      car
      stepsTitle="O que acontece agora"
      [steps]="model().steps"
      actionLabel="Abrir o aluguel"
      secondaryLabel="Criar outro"
      (action)="open.emit()"
      (secondary)="again.emit()"
      (closed)="open.emit()"
    />
  `,
})
export class CreatedSheet {
  readonly model = input.required<CreatedSteps>();
  readonly photo = input<string | null>(null);
  readonly photoAlt = input('');
  readonly open = output<void>();
  readonly again = output<void>();
}

/**
 * Sem internet (prancha LuxoErro). Não promete tentar sozinho: um segundo POST no escuro poderia
 * criar dois aluguéis, então "Tentar agora" confere com o servidor antes de criar.
 */
@Component({
  selector: 'app-rc-offline-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconRow, ResultSheet],
  template: `
    <app-result-sheet
      kind="error"
      lead="A internet caiu."
      title="O que você preencheu está salvo"
      data-testid="offline-sheet"
      [message]="message()"
      actionLabel="Tentar agora"
      secondaryLabel="Continuar depois"
      (action)="retry.emit()"
      (secondary)="later.emit()"
      (closed)="closed.emit()"
    >
      <ul class="m-0 flex list-none flex-col gap-1 p-0">
        @for (line of saved(); track line.title) {
          <li><app-icon-row icon="check" done [title]="line.title" [detail]="line.detail" /></li>
        }
      </ul>
    </app-result-sheet>
  `,
})
export class OfflineSheet {
  readonly stage = input.required<OfflineStage>();
  readonly saved = input<readonly SavedLine[]>([]);
  readonly retry = output<void>();
  readonly later = output<void>();
  readonly closed = output<void>();

  protected readonly message = computed(() =>
    this.stage() === 'check'
      ? 'Nada foi criado ainda.'
      : 'Não deu para confirmar se o aluguel foi criado. Ao tentar de novo, a gente confere antes.',
  );
}
