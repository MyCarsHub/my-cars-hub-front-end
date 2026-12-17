import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AXIS_LOCK_PX, DragPoint, LONG_PRESS_MS, NoteSwipe, REVEAL_PX, lockAxis, swipeOutcome } from './note-swipe';

describe('lockAxis', () => {
  it('nenhum eixo antes de ~10px; depois, o que andou mais', () => {
    expect(lockAxis(6, 4)).toBeNull();
    expect(lockAxis(AXIS_LOCK_PX - 1, 0)).toBeNull();
    expect(lockAxis(12, 3)).toBe('x');
    expect(lockAxis(-12, 3)).toBe('x');
    expect(lockAxis(4, 11)).toBe('y');
    // Diagonal empatada fica com a rolagem: o deslize nunca briga com o scroll.
    expect(lockAxis(11, 11)).toBe('y');
  });
});

describe('swipeOutcome', () => {
  it('esquerda revela e, até o fim, arquiva; direita pede a conclusão', () => {
    expect(swipeOutcome(-20, 300, true)).toBe('none');
    expect(swipeOutcome(-REVEAL_PX, 300, true)).toBe('reveal');
    expect(swipeOutcome(-200, 300, true)).toBe('archive');
    expect(swipeOutcome(REVEAL_PX, 300, true)).toBe('resolve');
    expect(swipeOutcome(REVEAL_PX, 300, false)).toBe('none');
  });
});

@Component({
  imports: [NoteSwipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-note-swipe noteId="n1" [canResolve]="canResolve()"
                    (swipeResolve)="log.push('resolve')" (swipeArchive)="log.push('archive')"
                    (dragStart)="log.push('drag')" (dragEnd)="ends.push($event)">
      <button type="button" data-inner (click)="log.push('click')">Cartão</button>
    </app-note-swipe>
  `,
})
class Host {
  readonly canResolve = signal(true);
  readonly log: string[] = [];
  readonly ends: DragPoint[] = [];
}

/** JSDOM não tem `PointerEvent`: um MouseEvent com os campos do ponteiro basta. */
function pointer(type: string, x: number, y: number, pointerType = 'touch'): MouseEvent {
  const e = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0 });
  Object.defineProperty(e, 'pointerId', { value: 1 });
  Object.defineProperty(e, 'pointerType', { value: pointerType });
  return e;
}

describe('NoteSwipe', () => {
  let host: Host;
  let swipe: HTMLElement;
  let inner: HTMLElement;
  let cmp: NoteSwipe;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    swipe = fixture.nativeElement.querySelector('app-note-swipe');
    inner = fixture.nativeElement.querySelector('[data-inner]');
    cmp = fixture.debugElement.children[0].injector.get(NoteSwipe);
  });

  it('deixa a rolagem com o navegador: touch-action pan-y', () => {
    expect(swipe.className).toContain('[touch-action:pan-y]');
  });

  it('trava o eixo vertical depois de 10px: o gesto sai e o cartão não anda', () => {
    inner.dispatchEvent(pointer('pointerdown', 100, 100));
    swipe.dispatchEvent(pointer('pointermove', 103, 104));
    expect(cmp.phase()).toBe('pending');
    swipe.dispatchEvent(pointer('pointermove', 104, 130));
    expect(cmp.phase()).toBe('idle');
    swipe.dispatchEvent(pointer('pointermove', 60, 140));
    expect(cmp.offset()).toBe(0);
    // O toque bloqueado pelo navegador para rolar não é barrado por nós.
    const touch = new Event('touchmove', { cancelable: true });
    swipe.dispatchEvent(touch);
    expect(touch.defaultPrevented).toBe(false);
  });

  it('trava o eixo horizontal: o cartão acompanha o dedo e a página não rola', () => {
    inner.dispatchEvent(pointer('pointerdown', 200, 100));
    swipe.dispatchEvent(pointer('pointermove', 185, 102));
    expect(cmp.phase()).toBe('swipe');
    swipe.dispatchEvent(pointer('pointermove', 150, 120));
    expect(cmp.offset()).toBe(-50);
    const touch = new Event('touchmove', { cancelable: true });
    swipe.dispatchEvent(touch);
    expect(touch.defaultPrevented).toBe(true);
  });

  it('deslizar à esquerda até o fim arquiva, e o toque não vira clique', () => {
    inner.dispatchEvent(pointer('pointerdown', 300, 100));
    swipe.dispatchEvent(pointer('pointermove', 280, 100));
    swipe.dispatchEvent(pointer('pointermove', 20, 100));
    swipe.dispatchEvent(pointer('pointerup', 20, 100));
    inner.click();
    expect(host.log).toEqual(['archive']);
  });

  it('deslize curto à esquerda deixa "Arquivar" aberto; tocar nele arquiva', () => {
    inner.dispatchEvent(pointer('pointerdown', 300, 100));
    swipe.dispatchEvent(pointer('pointermove', 285, 100));
    swipe.dispatchEvent(pointer('pointermove', 200, 100));
    swipe.dispatchEvent(pointer('pointerup', 200, 100));
    expect(cmp.phase()).toBe('open');
    TestBed.tick();
    const button = swipe.querySelector('[data-swipe-archive]') as HTMLButtonElement;
    button.dispatchEvent(pointer('pointerdown', 290, 100));
    button.dispatchEvent(pointer('pointerup', 290, 100));
    button.click();
    expect(host.log).toEqual(['archive']);
  });

  it('deslizar à direita pede a conclusão; nota feita não desliza à direita', () => {
    inner.dispatchEvent(pointer('pointerdown', 50, 100));
    swipe.dispatchEvent(pointer('pointermove', 65, 100));
    swipe.dispatchEvent(pointer('pointermove', 160, 100));
    swipe.dispatchEvent(pointer('pointerup', 160, 100));
    expect(host.log).toEqual(['resolve']);
    host.canResolve.set(false);
    TestBed.tick();
    inner.dispatchEvent(pointer('pointerdown', 50, 100));
    swipe.dispatchEvent(pointer('pointermove', 65, 100));
    swipe.dispatchEvent(pointer('pointermove', 160, 100));
    expect(cmp.offset()).toBe(0);
    swipe.dispatchEvent(pointer('pointerup', 160, 100));
    expect(host.log).toEqual(['resolve']);
  });

  it('segurar parado levanta o cartão para arrastar, com vibração onde houver', () => {
    vi.useFakeTimers();
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    inner.dispatchEvent(pointer('pointerdown', 100, 100));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(cmp.phase()).toBe('drag');
    expect(host.log).toEqual(['drag']);
    expect(vibrate).toHaveBeenCalled();
    swipe.dispatchEvent(pointer('pointermove', 100, 180));
    swipe.dispatchEvent(pointer('pointerup', 100, 180));
    expect(host.ends).toEqual([{ x: 100, y: 180 }]);
    vi.useRealTimers();
  });

  it('mouse: arrastar começa no movimento, sem segurar; clique simples continua clique', () => {
    inner.dispatchEvent(pointer('pointerdown', 100, 100, 'mouse'));
    swipe.dispatchEvent(pointer('pointerup', 100, 100, 'mouse'));
    inner.click();
    expect(host.log).toEqual(['click']);
    inner.dispatchEvent(pointer('pointerdown', 100, 100, 'mouse'));
    swipe.dispatchEvent(pointer('pointermove', 110, 110, 'mouse'));
    expect(cmp.phase()).toBe('drag');
  });
});
