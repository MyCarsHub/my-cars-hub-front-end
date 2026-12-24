import { ChangeDetectionStrategy, Component, afterNextRender, computed, input, output, signal } from '@angular/core';

import { IconRow } from '../../../../components/core/icon-row/icon-row';
import { ResultSheet } from '../../../../components/core/result-sheet/result-sheet';
import { CreatedSteps } from './created-steps';
import { SendingScene } from './sending-scene';
import { SendingView } from './sending-view';

export interface SavedLine {
  readonly title: string;
  readonly detail: string;
}

/**
 * O envio e o "Aluguel criado" do visual novo, em uma folha só: "Criando o aluguel" (prancha
 * `FolhaEnviando`) enquanto não há `model`, e o resultado (prancha `LuxoCriado`) quando a cena
 * termina. Fechar o resultado também abre o aluguel, como hoje.
 */
@Component({
  selector: 'app-rc-created-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ResultSheet, SendingScene],
  template: `
    <app-result-sheet
      kind="success"
      lead="Aluguel criado"
      data-testid="created-sheet"
      [pending]="!told()"
      [title]="told() ? (model()?.title ?? '') : 'Novo aluguel'"
      [message]="model()?.message ?? ''"
      [photo]="photo()"
      [photoAlt]="photoAlt()"
      car
      carParked
      stepsTitle="O que acontece agora"
      [steps]="model()?.steps ?? []"
      actionLabel="Abrir o aluguel"
      secondaryLabel="Criar outro"
      (action)="open.emit()"
      (secondary)="again.emit()"
      (closed)="open.emit()"
    >
      <p resultPending role="status" class="sr-only">{{ said() }}</p>
      @if (scene()) {
        <app-sending-scene resultPending [view]="view()" [answered]="model() !== null" (finished)="told.set(true)" (gone)="scene.set(false)" />
      }
    </app-result-sheet>
  `,
})
export class CreatedSheet {
  readonly view = input.required<SendingView>();
  /** `null` até o servidor responder que criou. */
  readonly model = input.required<CreatedSteps | null>();
  readonly photo = input<string | null>(null);
  readonly photoAlt = input('');
  readonly open = output<void>();
  readonly again = output<void>();

  protected readonly scene = signal(true);
  /** A cena terminou: o resultado está na tela. */
  protected readonly told = signal(false);
  /** Para leitores de tela: as duas frases, uma vez cada. A região nasce vazia para ser ouvida. */
  private readonly ready = signal(false);
  protected readonly said = computed(() => (this.told() ? 'Aluguel criado' : this.ready() ? 'Criando o aluguel' : ''));

  constructor() {
    afterNextRender(() => this.ready.set(true));
  }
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
      title="Nada foi perdido"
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
  /** Um POST ficou sem resposta: não dá para dizer que nada foi criado. */
  readonly unconfirmed = input(false);
  readonly saved = input<readonly SavedLine[]>([]);
  readonly retry = output<void>();
  readonly later = output<void>();
  readonly closed = output<void>();

  protected readonly message = computed(() =>
    this.unconfirmed()
      ? 'Não deu para confirmar se o aluguel foi criado. Ao tentar de novo, a gente confere antes.'
      : 'Nada foi criado ainda.',
  );
}
