import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
                    (dragStart)="log.push('drag')" (dragEnd)="ends.push($event)" (dragCancel)="log.push('cancel')">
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
  let fixture: ComponentFixture<Host>;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    fixture = TestBed.createComponent(Host);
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

  describe('arrasto no iPhone (bug de produção 18/12)', () => {
    afterEach(() => vi.useRealTimers());

    function lift(): void {
      if (!vi.isFakeTimers()) vi.useFakeTimers();
      inner.dispatchEvent(pointer('pointerdown', 100, 100));
      vi.advanceTimersByTime(LONG_PRESS_MS);
      TestBed.tick();
    }
    const card = (): HTMLElement => swipe.querySelector('[data-swipe-card]') as HTMLElement;
    const rect = (top: number): DOMRect => ({ left: 0, top, right: 300, bottom: top + 120, width: 300, height: 120, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;

    it('o cartão levantado sai do contexto de empilhamento do mural: o hospedeiro sobe (z-index)', () => {
      lift();
      expect(swipe.classList.contains('z-40')).toBe(true);
    });

    it('segurar não abre o menu do sistema: sem callout, sem seleção e sem contextmenu', () => {
      vi.useFakeTimers();
      inner.dispatchEvent(pointer('pointerdown', 100, 100));
      TestBed.tick();
      expect(swipe.classList.contains('no-callout')).toBe(true);
      const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      inner.dispatchEvent(menu);
      expect(menu.defaultPrevented).toBe(true);
    });

    it('o mural muda de altura durante o arrasto: o cartão continua sob o dedo', () => {
      let top = 200;
      vi.spyOn(swipe, 'getBoundingClientRect').mockImplementation(() => rect(top));
      lift();
      // A lista desce 128px (zona nova acima): o cartão compensa e não pula para longe do dedo.
      top = 328;
      swipe.dispatchEvent(pointer('pointermove', 100, 150));
      TestBed.tick();
      expect(card().style.translate).toBe('0px -78px');
    });

    it('levanta com escala e sombra; a página não rola durante o arrasto', () => {
      lift();
      expect(card().style.scale).toBe('1.03');
      expect(card().classList.contains('lifted')).toBe(true);
      const touch = new Event('touchmove', { cancelable: true });
      swipe.dispatchEvent(touch);
      expect(touch.defaultPrevented).toBe(true);
    });

    it('soltar anima o cartão até o lugar novo (FLIP) e volta ao repouso', async () => {
      let top = 200;
      vi.spyOn(swipe, 'getBoundingClientRect').mockImplementation(() => rect(top));
      lift();
      swipe.dispatchEvent(pointer('pointermove', 100, 300));
      swipe.dispatchEvent(pointer('pointerup', 100, 300));
      expect(cmp.phase()).toBe('drop');
      // A lista reordenou: o lugar novo fica 150px abaixo; o cartão sai de onde o dedo soltou.
      top = 350;
      TestBed.tick();
      expect(card().style.translate).toBe('0px 50px');
      await vi.advanceTimersByTimeAsync(400);
      TestBed.tick();
      expect(cmp.phase()).toBe('idle');
      expect(card().style.translate).toBe('');
      expect(host.ends).toEqual([{ x: 100, y: 300 }]);
    });

    /** `requestAnimationFrame` controlado: guarda os quadros pedidos e os cancelados. */
    function frames(): { queued: Map<number, FrameRequestCallback>; cancelled: number[]; run: () => void; restore: () => void } {
      const queued = new Map<number, FrameRequestCallback>();
      const cancelled: number[] = [];
      let next = 1;
      // Relógio falso antes dos espiões: instalado depois, ele trocaria o requestAnimationFrame.
      vi.useFakeTimers();
      const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => {
        queued.set(next, cb);
        return next++;
      });
      const caf = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id: number) => {
        cancelled.push(id);
        queued.delete(id);
      });
      const run = (): void => {
        const batch = Array.from(queued.entries());
        queued.clear();
        for (const [, cb] of batch) cb(0);
        TestBed.tick();
      };
      const restore = (): void => {
        raf.mockRestore();
        caf.mockRestore();
      };
      return { queued, cancelled, run, restore };
    }

    function dropAt300(top: { value: number }): void {
      vi.spyOn(swipe, 'getBoundingClientRect').mockImplementation(() => rect(top.value));
      lift();
      swipe.dispatchEvent(pointer('pointermove', 100, 300));
      swipe.dispatchEvent(pointer('pointerup', 100, 300));
      expect(cmp.phase()).toBe('drop');
    }

    it('pouso em dois quadros: o cartão só começa a animar depois do segundo requestAnimationFrame', () => {
      const f = frames();
      try {
        const top = { value: 200 };
        dropAt300(top);
        top.value = 350;
        TestBed.tick();
        expect(card().style.translate).toBe('0px 50px');
        expect(card().style.transition).toBe('none');
        expect(f.queued.size).toBe(1);
        f.run();
        // Primeiro quadro: o ponto de partida já pintado, ainda sem transição.
        expect(card().style.translate).toBe('0px 50px');
        expect(card().style.transition).toBe('none');
        expect(f.queued.size).toBe(1);
        f.run();
        expect(card().style.translate).toBe('');
        expect(card().style.transition).toContain('translate 240ms');
      } finally {
        f.restore();
      }
    });

    it('pointercancel antes do render do pouso: nenhum timer nem quadro fica pendente e o pouso não começa', () => {
      const f = frames();
      try {
        dropAt300({ value: 200 });
        swipe.dispatchEvent(pointer('pointercancel', 100, 300));
        TestBed.tick();
        expect(cmp.phase()).toBe('idle');
        expect(f.queued.size).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
        expect(card().style.translate).toBe('');
        expect(host.log).toEqual(['drag']);
      } finally {
        f.restore();
      }
    });

    it('Esc entre os quadros do pouso: o quadro pedido é cancelado e nada mais roda', () => {
      const f = frames();
      try {
        const top = { value: 200 };
        dropAt300(top);
        top.value = 350;
        TestBed.tick();
        const pending = Array.from(f.queued.keys());
        expect(pending).toHaveLength(1);
        swipe.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(cmp.phase()).toBe('idle');
        expect(f.cancelled).toEqual(expect.arrayContaining(pending));
        expect(f.queued.size).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
        TestBed.tick();
        expect(card().style.translate).toBe('');
      } finally {
        f.restore();
      }
    });

    it('rolar antes de completar o "segurar" não levanta o cartão', () => {
      vi.useFakeTimers();
      inner.dispatchEvent(pointer('pointerdown', 100, 100));
      vi.advanceTimersByTime(LONG_PRESS_MS / 2);
      swipe.dispatchEvent(pointer('pointermove', 101, 130));
      vi.advanceTimersByTime(LONG_PRESS_MS);
      expect(cmp.phase()).toBe('idle');
      expect(host.log).toEqual([]);
    });

    it('movimento reduzido: sem transição e o soltar vai direto ao repouso', () => {
      const prev = Object.getOwnPropertyDescriptor(window, 'matchMedia');
      Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: true }), configurable: true });
      lift();
      expect(card().style.transition).toBe('none');
      swipe.dispatchEvent(pointer('pointerup', 100, 140));
      expect(cmp.phase()).toBe('idle');
      if (prev) Object.defineProperty(window, 'matchMedia', prev);
      else delete (window as { matchMedia?: unknown }).matchMedia;
    });
  });

  describe('cancelamento e limpeza', () => {
    afterEach(() => vi.useRealTimers());

    it('pointercancel no meio do deslize: o cartão volta, nada é emitido', () => {
      inner.dispatchEvent(pointer('pointerdown', 300, 100));
      swipe.dispatchEvent(pointer('pointermove', 285, 100));
      swipe.dispatchEvent(pointer('pointermove', 100, 100));
      expect(cmp.offset()).toBe(-200);
      swipe.dispatchEvent(pointer('pointercancel', 100, 100));
      expect(cmp.phase()).toBe('idle');
      expect(cmp.offset()).toBe(0);
      expect(host.log).toEqual([]);
    });

    it('pointercancel no arrasto: avisa o mural (dragCancel) e solta o cartão', () => {
      vi.useFakeTimers();
      inner.dispatchEvent(pointer('pointerdown', 100, 100));
      vi.advanceTimersByTime(LONG_PRESS_MS);
      expect(cmp.phase()).toBe('drag');
      swipe.dispatchEvent(pointer('pointercancel', 100, 140));
      expect(cmp.phase()).toBe('idle');
      expect(host.log).toEqual(['drag', 'cancel']);
      expect(host.ends).toEqual([]);
    });

    it('pointercancel antes do "segurar": o arrasto não começa depois', () => {
      vi.useFakeTimers();
      inner.dispatchEvent(pointer('pointerdown', 100, 100));
      swipe.dispatchEvent(pointer('pointercancel', 100, 100));
      vi.advanceTimersByTime(LONG_PRESS_MS * 2);
      expect(cmp.phase()).toBe('idle');
      expect(host.log).toEqual([]);
    });

    it('destruído no meio do gesto: o arrasto não começa depois e o touchmove não é mais barrado', () => {
      vi.useFakeTimers();
      // Arquivar deixa o timer que zera o deslocamento; o toque seguinte deixa o do "segurar".
      inner.dispatchEvent(pointer('pointerdown', 300, 100));
      swipe.dispatchEvent(pointer('pointermove', 285, 100));
      swipe.dispatchEvent(pointer('pointermove', 20, 100));
      swipe.dispatchEvent(pointer('pointerup', 20, 100));
      inner.dispatchEvent(pointer('pointerdown', 100, 100));
      expect(cmp.phase()).toBe('pending');
      fixture.destroy();
      vi.advanceTimersByTime(LONG_PRESS_MS * 2);
      expect(cmp.phase()).toBe('pending');
      expect(host.log).toEqual(['archive']);
      const touch = new Event('touchmove', { cancelable: true });
      swipe.dispatchEvent(touch);
      expect(touch.defaultPrevented).toBe(false);
    });
  });
});
