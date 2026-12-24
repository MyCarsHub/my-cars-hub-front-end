import { DOCUMENT } from '@angular/common';
import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  ComponentRef,
  DestroyRef,
  EnvironmentInjector,
  ErrorHandler,
  createComponent,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NavigationEnd, NavigationExtras, Router } from '@angular/router';
import { Subscription, filter } from 'rxjs';

import type { VehicleThumbSource } from '../../vehicles/vehicle-thumb/vehicle-thumb';
import { UiNext } from '../../../services/ui-next.service';
import { ResultSheet, ResultStep, ResultTone } from './result-sheet';

/** O que a folha "deu certo" conta: sai da RESPOSTA do servidor, nunca do formulário. */
export interface SavedMoment {
  /** "Multa salva": o que aconteceu. */
  readonly lead: string;
  /** De quem ou de quanto. */
  readonly title: string;
  readonly tone?: ResultTone;
  /** O retrato da cena: o carro do registro (foto ou desenho) ou as iniciais da pessoa. */
  readonly vehicle?: VehicleThumbSource | null;
  readonly person?: string;
  /** O acontecimento é de um carro. */
  readonly car?: boolean;
  readonly stepsTitle?: string;
  readonly steps: readonly ResultStep[];
  readonly actionLabel: string;
  /** Vazio: a cena tem uma saída só. */
  readonly secondaryLabel: string;
}

/**
 * Uma saída da folha. `go` navega: a folha fica até a outra página abrir, então o formulário não
 * volta a receber toque; enquanto ela abre, dá para escolher a outra saída ou fechar. `then` só fecha
 * a folha, e roda depois que ela saiu. `stay` roda no próprio toque (abrir o WhatsApp) e a folha
 * continua.
 */
export type MomentWay =
  | { readonly go: () => Promise<boolean> }
  | { readonly then: () => void }
  | { readonly stay: () => void };

export interface MomentWays {
  readonly action: MomentWay;
  readonly secondary: MomentWay;
  /** X, Esc, arrastar e tocar fora. Sem ela, vale a ação. */
  readonly closed?: MomentWay;
  /** A outra página não abriu (sem conexão, versão nova no ar): o que está salvo não se salva de novo. */
  readonly stayed?: () => void;
}

/** O caso comum: a ação abre o registro salvo, a outra volta para a lista. */
export interface RecordWays {
  readonly page: readonly string[];
  readonly list: readonly string[];
  /** Vai junto ao abrir o registro. */
  readonly extras?: NavigationExtras;
  readonly stayed?: () => void;
}

type Exit = 'action' | 'secondary' | 'closed';

@Component({
  selector: 'app-saved-moment',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ResultSheet],
  template: `
    <app-result-sheet
      kind="success"
      data-testid="saved-moment"
      [lead]="moment().lead"
      [title]="moment().title"
      [tone]="moment().tone ?? 'blue'"
      [car]="moment().car ?? false"
      [vehicle]="moment().vehicle ?? null"
      [person]="moment().person ?? ''"
      [stepsTitle]="moment().steps.length ? (moment().stepsTitle ?? 'O que ficou salvo') : ''"
      [steps]="moment().steps"
      [actionLabel]="moment().actionLabel"
      [secondaryLabel]="moment().secondaryLabel"
      [opening]="opening()"
      (action)="chosen.emit('action')"
      (secondary)="chosen.emit('secondary')"
      (closed)="chosen.emit('closed')"
    />
  `,
})
export class SavedMomentSheet {
  readonly moment = input.required<SavedMoment>();
  readonly chosen = output<Exit>();
  readonly opening = signal(false);
  private readonly sheet = viewChild.required(ResultSheet);

  leave(): void {
    this.sheet().requestClose();
  }
}

/**
 * O fim de um cadastro no visual novo (pranchas `LuxoCriado` e `LuxoMultaPaga`). Criar num contexto
 * de injeção e chamar com a resposta na mão:
 *
 *   private readonly celebrate = injectSavedMoment();
 *   if (this.celebrate(() => fineSaved(fine), { page: ['/multas', fine.id], list: ['/multas'] })) return;
 *   this.notifications.success('Multa salva.');
 *
 * `false`: visual de hoje, a tela já saiu, ou a resposta veio sem o que a cena conta; nada foi
 * mostrado e quem chama segue com o aviso. O registro já está salvo: a cena nunca pode esconder isso. A folha vive com a tela que a abriu
 * e some quando qualquer navegação termina.
 */
export function injectSavedMoment(): (content: () => SavedMoment, to: MomentWays | RecordWays) => boolean {
  const app = inject(ApplicationRef);
  const environmentInjector = inject(EnvironmentInjector);
  const document = inject(DOCUMENT);
  const router = inject(Router);
  const errors = inject(ErrorHandler);
  const next = inject(UiNext).on;
  const destroyRef = inject(DestroyRef);
  let open: { sheet: ComponentRef<SavedMomentSheet>; moves: Subscription } | null = null;

  const drop = () => {
    open?.moves.unsubscribe();
    open?.sheet.destroy();
    open = null;
  };
  destroyRef.onDestroy(drop);

  return (content, to) => {
    if (!next() || destroyRef.destroyed) return false;
    let moment: SavedMoment;
    try {
      moment = content();
    } catch (error: unknown) {
      errors.handleError(error);
      return false;
    }
    drop();
    const ways: MomentWays =
      'action' in to
        ? to
        : {
            action: { go: () => router.navigate([...to.page], to.extras) },
            secondary: { go: () => router.navigate([...to.list]) },
            stayed: to.stayed,
          };
    const sheet = createComponent(SavedMomentSheet, { environmentInjector });
    sheet.setInput('moment', moment);
    document.body.appendChild(sheet.location.nativeElement);
    app.attachView(sheet.hostView);

    let left = false;
    /** A saída cuja página está abrindo. */
    let going: MomentWay | null = null;
    let after: (() => void) | null = null;
    const exit = (way: MomentWay, gone: boolean) => {
      if ('stay' in way) {
        way.stay();
        return;
      }
      if ('then' in way) {
        left = true;
        going = null;
        if (gone) {
          drop();
          way.then();
          return;
        }
        after = way.then;
        sheet.instance.leave();
        return;
      }
      going = way;
      sheet.instance.opening.set(way === ways.action && !gone);
      const stay = () => {
        // Outra folha já pode estar no lugar desta, ou outra saída ter cancelado esta.
        if ((open && open.sheet !== sheet) || going !== way) return;
        drop();
        ways.stayed?.();
      };
      way.go().then(
        (opened) => {
          if (!opened) stay();
        },
        (error: unknown) => {
          stay();
          errors.handleError(error);
        },
      );
    };
    sheet.instance.chosen.subscribe((chosen) => {
      if (after) {
        if (chosen !== 'closed') return;
        const run = after;
        after = null;
        drop();
        run();
        return;
      }
      if (left) return;
      const closed = chosen === 'closed';
      const way = closed ? (ways.closed ?? ways.action) : ways[chosen];
      // Já está abrindo: o mesmo toque não abre outra vez. Fechar tira a folha e a página chega depois.
      if (going && (closed ? !ways.closed : way === going)) {
        if (closed) drop();
        return;
      }
      exit(way, closed);
    });
    const moves = router.events.pipe(filter((event) => event instanceof NavigationEnd)).subscribe(drop);
    open = { sheet, moves };
    return true;
  };
}
