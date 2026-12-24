import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { provideUiNextOn } from '../../../services/ui-next.testing';
import { stubMedia } from '../../core/bottom-sheet/sheet.testing';
import { DataList, DataListCell, type DataListColumn } from './data-list';

interface Row {
  readonly id: string;
}
interface Played {
  readonly el: HTMLElement;
  readonly frames: Keyframe[];
  readonly animation: { onfinish: (() => void) | null; cancel(): void; reverse(): void };
}

@Component({
  imports: [DataList, DataListCell],
  template: `
    <app-data-list [columns]="columns" [rows]="rows" [rowId]="id" [gone]="gone()">
      <ng-template dataListCell="id" let-row
        ><a href="#" [id]="'link-' + row.id">{{ row.id }}</a></ng-template
      >
    </app-data-list>
  `,
})
class Host {
  readonly columns: readonly DataListColumn<Row>[] = [
    { key: 'id', header: 'Id', value: (r) => r.id, primary: true },
  ];
  readonly rows: readonly Row[] = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  readonly id = (r: Row): string => r.id;
  readonly gone = signal<ReadonlySet<string>>(new Set());
}

describe('DataList: a row out of sight', () => {
  let fixture: ComponentFixture<Host>;
  let played: Played[];
  let columns: number;

  const cards = (): string[] =>
    Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-card]'),
      (el) => el.dataset['record']!,
    );
  const set = (...ids: string[]): void => {
    fixture.componentInstance.gone.set(new Set(ids));
    fixture.detectChanges();
  };
  const finish = (): void => {
    for (const p of played.splice(0)) p.animation.onfinish?.();
    fixture.detectChanges();
  };
  const start = (reduced = false): void => {
    stubMedia(...(reduced ? ['reduced-motion'] : []));
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
  };

  beforeEach(() => {
    played = [];
    columns = 1;
    // Só os cartões têm tamanho; cada um mede 80px e a posição é a da vez dele.
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.matches('[data-card]') && this.style.display !== 'none' ? 80 : 0;
    });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const line = Array.from(this.parentElement?.children ?? []).filter(
        (el) => (el as HTMLElement).style.display !== 'none',
      );
      const at = line.indexOf(this);
      return new DOMRect((at % columns) * 300, Math.floor(at / columns) * 80, 300, 80);
    });
    Object.assign(HTMLElement.prototype, {
      animate(this: HTMLElement, frames: Keyframe[]) {
        const animation = { onfinish: null, cancel: vi.fn(), reverse: vi.fn() };
        played.push({ el: this, frames, animation });
        return animation;
      },
    });
    TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
  });

  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'animate');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('it slides aside while the ones below close the space, and only then leaves the DOM', () => {
    start();
    set('b');
    expect(cards()).toEqual(['a', 'b', 'c']);
    expect(played.map((p) => [p.el.dataset['record'], p.frames.at(-1)])).toEqual([
      ['b', { opacity: 0, transform: 'translateX(-2.875rem)' }],
      ['c', { transform: 'translate(0px, -80px)' }],
    ]);
    finish();
    expect(cards()).toEqual(['a', 'c']);
  });

  it('in two columns (tablet) the next one crosses to the other column, over nobody', () => {
    columns = 2;
    start();
    set('b');
    expect(played.map((p) => [p.el.dataset['record'], p.frames.at(-1)])).toEqual([
      ['b', { opacity: 0, transform: 'translateX(-2.875rem)' }],
      ['c', { transform: 'translate(300px, -80px)' }],
    ]);
  });

  it('undone after it left: it comes in from the side and the others make room', () => {
    start();
    set('b');
    finish();
    set();
    expect(cards()).toEqual(['a', 'b', 'c']);
    expect(played.map((p) => [p.el.dataset['record'], p.frames[0]])).toEqual([
      ['b', { opacity: 0, transform: 'translateX(-2.875rem)' }],
      ['c', { transform: 'translate(0px, -80px)' }],
    ]);
  });

  it('undone in the middle: the same movement goes back, and the row answers again', () => {
    start();
    set('b');
    const row = played[0];
    expect(row.el.inert).toBe(true);
    set();
    expect(row.animation.reverse).toHaveBeenCalled();
    expect(row.el.inert).toBe(false);
    finish();
    expect(cards()).toEqual(['a', 'b', 'c']);
  });

  it('the focus of the row goes to its neighbour', () => {
    start();
    const link = (id: string): HTMLElement =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-card] #link-${id}`)!;
    document.body.append(fixture.nativeElement as HTMLElement);
    link('b').focus();
    set('b');
    finish();
    expect(document.activeElement).toBe(link('c'));
  });

  it('reduced motion: gone and back at once', () => {
    start(true);
    set('b');
    expect(played).toHaveLength(0);
    expect(cards()).toEqual(['a', 'c']);
    set();
    expect(cards()).toEqual(['a', 'b', 'c']);
  });
});
