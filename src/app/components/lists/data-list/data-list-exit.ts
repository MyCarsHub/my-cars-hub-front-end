import {
  ElementRef,
  Injector,
  type Signal,
  afterNextRender,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';

import { prefersReducedMotion } from '../../../utils/spring';

type RowId = string | number;

/** Pranchas `LuxoExcluir`: a linha sai para o lado e as outras fecham o espaço, juntas. */
const EASE = 'cubic-bezier(0.2, 0.9, 0.25, 1)';
const OPTIONS: KeyframeAnimationOptions = { duration: 350, easing: EASE, fill: 'both' };
/** A saída espera o diálogo que a confirmou sumir: antes disso ela aconteceria atrás dele. */
const LEAVE: KeyframeAnimationOptions = { ...OPTIONS, delay: 200 };
const ASIDE = 'translateX(-2.875rem)';
const RECORD = '[data-record]';

/**
 * As linhas que saíram da vista de uma `app-data-list` (`gone`). `away` anda um movimento atrás: a
 * linha só deixa o DOM depois de sair, e volta para ele antes de entrar. Sem movimento (visual de
 * hoje, movimento reduzido) os dois são iguais. Só `transform` e `opacity`.
 */
export class DataListExit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly leaving = new Map<RowId, Animation[]>();
  private readonly rowsAway = signal<ReadonlySet<RowId>>(new Set());
  readonly away = this.rowsAway.asReadonly();

  constructor(gone: Signal<ReadonlySet<RowId>>, moves: Signal<boolean>) {
    effect(() => {
      const now = gone();
      untracked(() => this.follow(now, moves() && !prefersReducedMotion()));
    });
  }

  private follow(gone: ReadonlySet<RowId>, moves: boolean): void {
    const away = this.rowsAway();
    for (const id of gone) {
      if (!away.has(id) && !this.leaving.has(id) && !(moves && this.leave(id))) this.drop(id);
    }
    for (const id of [...this.leaving.keys()]) if (!gone.has(id)) this.turnBack(id);
    const back = [...away].filter((id) => !gone.has(id));
    if (!back.length) return;
    const before = moves ? this.tops() : null;
    this.rowsAway.set(new Set([...away].filter((id) => gone.has(id))));
    if (before) afterNextRender(() => this.enter(before, back), { injector: this.injector });
  }

  /** `false`: a linha não está na tela, não há o que mover. */
  private leave(id: RowId): boolean {
    const row = this.records().get(String(id));
    if (!row?.animate) return false;
    const before = this.tops();
    row.style.display = 'none';
    const after = this.tops();
    row.style.display = '';
    row.inert = true;
    const moving = [
      row.animate([{}, { opacity: 0, transform: ASIDE }], LEAVE),
      ...this.slide((key) => (after.get(key) ?? 0) - (before.get(key) ?? 0), 'out', id),
    ];
    this.leaving.set(id, moving);
    moving[0].onfinish = () => {
      this.leaving.delete(id);
      this.passFocus(row);
      this.drop(id);
      afterNextRender(() => moving.forEach((m) => m.cancel()), { injector: this.injector });
    };
    return true;
  }

  /** Desfeito no meio da saída: volta de onde está. */
  private turnBack(id: RowId): void {
    const moving = this.leaving.get(id) ?? [];
    this.leaving.delete(id);
    const row = this.records().get(String(id));
    if (row) row.inert = false;
    for (const animation of moving) {
      animation.onfinish = () => animation.cancel();
      animation.reverse();
    }
  }

  private enter(before: ReadonlyMap<string, number>, back: readonly RowId[]): void {
    const after = this.tops();
    const rows = this.records();
    const entering = back.flatMap((id) => {
      const row = rows.get(String(id));
      return row?.animate ? [row.animate([{ opacity: 0, transform: ASIDE }, {}], OPTIONS)] : [];
    });
    const others = this.slide((key) => {
      const was = before.get(key);
      return was === undefined ? 0 : was - (after.get(key) ?? 0);
    }, 'in');
    for (const animation of [...entering, ...others]) animation.onfinish = () => animation.cancel();
  }

  private slide(by: (key: string) => number, way: 'in' | 'out', except?: RowId): Animation[] {
    return [...this.records()].flatMap(([key, row]) => {
      const distance = key === String(except) ? 0 : by(key);
      if (!distance || !row.animate) return [];
      const moved = { transform: `translateY(${distance}px)` };
      return [way === 'out' ? row.animate([{}, moved], LEAVE) : row.animate([moved, {}], OPTIONS)];
    });
  }

  private drop(id: RowId): void {
    this.rowsAway.update((ids) => new Set([...ids, id]));
  }

  /** O foco estava na linha que saiu (o menu o devolveu a ela): vai para a vizinha. */
  private passFocus(row: HTMLElement): void {
    const { activeElement, body } = row.ownerDocument;
    if (activeElement !== body && !row.contains(activeElement)) return;
    const near = [row.nextElementSibling, row.previousElementSibling].find((el) =>
      el?.matches(RECORD),
    );
    near?.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true });
  }

  /** As que estão à vista: a tabela e os cartões existem os dois, um deles sem tamanho. */
  private records(): Map<string, HTMLElement> {
    const all = Array.from(this.host.querySelectorAll<HTMLElement>(RECORD));
    const seen = all.filter(
      (el) => el.offsetHeight > 0 && getComputedStyle(el).visibility !== 'hidden',
    );
    return new Map(seen.map((el) => [el.dataset['record'] ?? '', el]));
  }

  private tops(): Map<string, number> {
    return new Map([...this.records()].map(([key, el]) => [key, el.getBoundingClientRect().top]));
  }
}
