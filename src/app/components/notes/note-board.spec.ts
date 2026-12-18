import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NoteDto } from '../../types/note.types';
import { NoteBoard, NoteBoardMove } from './note-board';
import { LONG_PRESS_MS } from './note-swipe';
import { noteFixture } from './notes.testing';

@Component({
  imports: [NoteBoard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-note-board [notes]="notes()" today="2026-12-16" (moved)="moves.push($event)" />`,
})
class Host {
  readonly notes = signal<readonly NoteDto[]>([
    noteFixture({ id: 'a', title: 'A' }),
    noteFixture({ id: 'b', title: 'B' }),
  ]);
  readonly moves: NoteBoardMove[] = [];
}

function pointer(type: string, x: number, y: number): MouseEvent {
  const e = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0 });
  Object.defineProperty(e, 'pointerId', { value: 1 });
  Object.defineProperty(e, 'pointerType', { value: 'touch' });
  return e;
}

describe('NoteBoard: arrasto no celular', () => {
  let fixture: ComponentFixture<Host>;
  let el: HTMLElement;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    el = fixture.nativeElement;
  });
  afterEach(() => vi.useRealTimers());

  const slot = (id: string): HTMLElement => el.querySelector(`[data-note-slot="${id}"]`) as HTMLElement;

  function liftA(): void {
    vi.useFakeTimers();
    slot('a').querySelector('[data-note-open]')!.dispatchEvent(pointer('pointerdown', 50, 20));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    TestBed.tick();
  }

  it('sem notas prioritárias, levantar um cartão não empurra a lista: a zona "Prioridade" flutua', () => {
    const list = el.querySelector('[data-notes-list]') as HTMLElement;
    const before = list.previousElementSibling;
    liftA();
    // Nada novo entra no fluxo acima da lista (era isso que fazia o cartão pular do dedo).
    expect(list.previousElementSibling).toBe(before);
    const zone = el.querySelector('[data-notes-priority]') as HTMLElement;
    expect(zone).not.toBeNull();
    expect(zone.className).toContain('fixed');
    expect(el.querySelector('[data-drop-archive]')).not.toBeNull();
  });

  it('soltar sobre a zona "Prioridade" flutuante prioriza o cartão', () => {
    liftA();
    const zone = el.querySelector('[data-drop-float]') as HTMLElement;
    vi.spyOn(zone, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, right: 400, bottom: 80, width: 400, height: 80, x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);
    const swipe = slot('a');
    swipe.dispatchEvent(pointer('pointermove', 50, 40));
    swipe.dispatchEvent(pointer('pointerup', 50, 40));
    expect(fixture.componentInstance.moves).toHaveLength(1);
    expect(fixture.componentInstance.moves[0].plan.request.priority).toBe('HIGH');
  });

  it('o cartão sob o dedo abre espaço: o vizinho de cima/baixo recebe a marca de soltar', () => {
    liftA();
    const board = fixture.debugElement.children[0].componentInstance as NoteBoard;
    board.over.set({ kind: 'card', id: 'b', place: 'before' });
    TestBed.tick();
    expect(slot('b').classList.contains('drop-before')).toBe(true);
    expect(slot('a').hasAttribute('data-dragging')).toBe(true);
  });
});
