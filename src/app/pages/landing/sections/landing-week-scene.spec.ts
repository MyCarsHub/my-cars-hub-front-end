import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LandingWeekScene } from './landing-week-scene';

type Entry = Pick<IntersectionObserverEntry, 'isIntersecting' | 'intersectionRatio'>;

/** O observador de verdade não existe aqui: o teste diz quando o desenho entra na tela. */
class FakeObserver {
  static last: FakeObserver | null = null;
  readonly observe = vi.fn();
  readonly disconnect = vi.fn();
  constructor(readonly report: (entries: Entry[]) => void) {
    FakeObserver.last = this;
  }
}

describe('movimento dos desenhos da semana', () => {
  beforeEach(() => {
    FakeObserver.last = null;
  });
  afterEach(() => vi.unstubAllGlobals());

  function render() {
    const fixture = TestBed.createComponent(LandingWeekScene);
    fixture.componentRef.setInput('scene', 'charge');
    fixture.detectChanges();
    TestBed.tick();
    const host = fixture.nativeElement as HTMLElement;
    const report = (isIntersecting: boolean, intersectionRatio = isIntersecting ? 1 : 0) => {
      FakeObserver.last?.report([{ isIntersecting, intersectionRatio }]);
      fixture.detectChanges();
      return host.className;
    };
    return { host, report, fixture };
  }

  it('sem o observador do navegador, o desenho fica parado e visível', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    expect(render().host.className).toBe('');
  });

  it('espera fora da tela e toca uma vez só, ao entrar', () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    const { host, report } = render();
    expect(FakeObserver.last?.observe).toHaveBeenCalledWith(host.firstElementChild);

    expect(report(false)).toBe('moving waiting');
    expect(FakeObserver.last?.disconnect).not.toHaveBeenCalled();
    expect(report(true)).toBe('moving');
    expect(FakeObserver.last?.disconnect).toHaveBeenCalledTimes(1);
  });

  it('quem já está vendo o desenho quando a página abre não o vê sumir', () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    const { report } = render();
    expect(report(true, 0.1)).toBe('');
    expect(FakeObserver.last?.disconnect).toHaveBeenCalledTimes(1);
  });

  it('para de observar quando a pessoa sai da página', () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    const { fixture } = render();
    fixture.destroy();
    expect(FakeObserver.last?.disconnect).toHaveBeenCalled();
  });
});
