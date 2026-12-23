import { DOCUMENT } from '@angular/common';
import { Injectable, effect, inject } from '@angular/core';

import { trapTab } from '../overlay/focus-trap';
import { ScrollLock } from '../overlay/scroll-lock.service';
import { PageRecede } from './page-recede';
import { TOP_RANK, hasTopLayer, lower, raise, raiseAboveAll } from './top-layer';

export interface StackedSheet {
  /** O elemento que vai para a camada do topo do navegador (`popover="manual"`). */
  readonly layer: HTMLElement;
  readonly panel: HTMLElement;
  /** O bloqueio de acesso: quem abre depois entra por baixo dele. */
  readonly pinned?: boolean;
  controls(): HTMLElement[];
  requestClose(): void;
  /** Outra folha entrou por cima (1) ou saiu (0). */
  recede(amount: number): void;
}

interface Entry {
  readonly sheet: StackedSheet;
  opener: HTMLElement | null;
  readonly release: () => void;
}

/**
 * Os popups abertos do visual novo, um em cima do outro. É daqui que sai o que só existe entre
 * eles: qual responde ao Esc e ao Tab (só o de cima), para quem o foco volta, a página que recua e
 * a trava de rolagem.
 *
 * Cada folha sobe para a camada do topo do navegador em vez de ser levada para o `body`: ela
 * continua no lugar no DOM (variáveis do `:host` de quem usa, `querySelector`, testes) e mesmo
 * assim não encolhe junto com a página que recua. Sem suporte a `popover`, fica no lugar e a
 * página não recua.
 */
@Injectable({ providedIn: 'root' })
export class SheetStack {
  private readonly document = inject(DOCUMENT);
  private readonly lock = inject(ScrollLock);
  private readonly page = new PageRecede(this.document);
  private readonly entries: Entry[] = [];
  private readonly shown = new Map<StackedSheet, number>();
  /** Travas que já existiam quando a primeira folha abriu. */
  private foreignLocks = 0;
  private covered = false;

  constructor() {
    // Quem trava a página DEPOIS das folhas abriu por cima delas (o visualizador de documentos).
    // A camada do topo ganha de qualquer z-index, então elas saem de lá até ele fechar.
    effect(() => this.cover(this.lock.count()));
  }

  /**
   * Abre por cima de tudo. Devolve quem tira a folha da pilha e devolve o foco; ele responde se ela
   * era a de cima.
   */
  enter(sheet: StackedSheet): () => boolean {
    if (this.entries.length === 0) {
      this.foreignLocks = this.lock.count();
      this.document.addEventListener('keydown', this.onKeydown);
    }
    const active = this.document.activeElement;
    const entry: Entry = {
      sheet,
      opener: active instanceof HTMLElement ? active : null,
      release: this.lock.hold(),
    };
    const pinned = sheet.pinned ? -1 : this.entries.findIndex((other) => other.sheet.pinned);
    this.entries.splice(pinned < 0 ? this.entries.length : pinned, 0, entry);
    this.page.whileInPlace(sheet.layer, () => raise(sheet.layer));
    if (sheet.pinned) raiseAboveAll(sheet.layer, TOP_RANK.paywall);
    return () => this.leave(entry);
  }

  /** O quanto da folha está na tela (0 a 1): a página e a folha de baixo recuam junto. */
  progress(sheet: StackedSheet, shown: number): void {
    if (shown > 0) this.shown.set(sheet, shown);
    else this.shown.delete(sheet);
    const index = this.entries.findIndex((entry) => entry.sheet === sheet);
    if (index > 0) this.entries[index - 1].sheet.recede(shown);
    this.recedePage();
  }

  private leave(entry: Entry): boolean {
    const index = this.entries.indexOf(entry);
    if (index < 0) return false;
    this.entries.splice(index, 1);
    entry.release();
    const above = this.entries[index];
    if (above) {
      // Fechou a de baixo primeiro: a de cima devolve o foco para quem abriu a primeira.
      if (above.opener && entry.sheet.layer.contains(above.opener)) above.opener = entry.opener;
    } else if (entry.opener?.isConnected) {
      entry.opener.focus({ preventScroll: true });
    }
    this.entries[index - 1]?.sheet.recede(above ? (this.shown.get(above.sheet) ?? 0) : 0);
    if (this.entries.length === 0) {
      this.covered = false;
      this.document.removeEventListener('keydown', this.onKeydown);
    }
    return !above;
  }

  private readonly onKeydown = (event: KeyboardEvent): void => {
    const top = this.entries.at(-1)?.sheet;
    if (!top || this.covered || event.defaultPrevented) return;
    if (event.key === 'Tab') {
      trapTab(event, top.panel, top.controls());
    } else if (event.key === 'Escape') {
      event.preventDefault();
      top.requestClose();
    }
  };

  private cover(locks: number): void {
    if (this.entries.length === 0) return;
    const foreign = locks - this.entries.length;
    this.foreignLocks = Math.min(this.foreignLocks, foreign);
    const covered = foreign > this.foreignLocks;
    if (covered === this.covered) return;
    this.covered = covered;
    for (const { sheet } of this.entries) (covered ? lower : raise)(sheet.layer);
    this.recedePage();
  }

  private recedePage(): void {
    this.page.to(this.covered || !hasTopLayer() ? 0 : Math.max(0, ...this.shown.values()));
  }
}
