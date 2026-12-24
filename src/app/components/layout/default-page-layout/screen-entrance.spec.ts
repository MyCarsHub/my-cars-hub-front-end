import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOOKS, lookProviders } from '../../../services/ui-next.testing';
import { stubMedia } from '../../core/bottom-sheet/sheet.testing';
import { ScreenEntrance } from './screen-entrance';

@Component({
  imports: [ScreenEntrance],
  template: `
    <div appScreenEntrance>
      <div class="rounded-card" id="b" data-top="200"></div>
      <div class="rounded-card" id="a" data-top="100"><div class="rounded-card" id="nested"></div></div>
      <div class="rounded-card" id="far" data-top="5000"></div>
      <div class="rounded-card enter-up" id="own"></div>
      <div class="rounded-card animate-pulse" id="bone"></div>
      <ul>
        @for (row of rows(); track row) {
          <li [id]="row" [attr.data-top]="300 + $index" [attr.data-left]="row.startsWith('right') ? 500 : 0"></li>
        }
      </ul>
    </div>
  `,
})
class Host {
  readonly rows = signal<string[]>([]);
}

let played: { id: string; delay: number | undefined }[];
let fills: (string | undefined)[];
let finish: ReturnType<typeof vi.fn>;

function mount(next = true): ComponentFixture<Host> {
  TestBed.configureTestingModule({ providers: [...lookProviders(next)] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  return fixture;
}

/** O observador responde numa microtarefa. */
async function show(fixture: ComponentFixture<Host>, rows: string[]): Promise<string[]> {
  played = [];
  fixture.componentInstance.rows.set(rows);
  fixture.detectChanges();
  await Promise.resolve();
  return played.map((one) => one.id);
}

describe('ScreenEntrance', () => {
  beforeEach(() => {
    played = [];
    fills = [];
    finish = vi.fn();
    stubMedia();
    Object.assign(HTMLElement.prototype, {
      animate(this: HTMLElement, _: Keyframe[], options: KeyframeAnimationOptions) {
        played.push({ id: this.id, delay: options.delay });
        fills.push(options.fill);
        return { finish };
      },
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const top = Number(this.dataset['top'] ?? 0);
      return { top, left: Number(this.dataset['left'] ?? 0), bottom: top + 50, height: 50 } as DOMRect;
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  });

  it('sobe em cascata de cima para baixo; fora: o de dentro, o abaixo da dobra, o que já tem a sua e o esqueleto', () => {
    mount();
    expect(played).toEqual([
      { id: 'a', delay: 0 },
      { id: 'b', delay: 40 },
    ]);
  });

  it('duas colunas: cada uma desce no próprio ritmo, um passo depois da esquerda', async () => {
    const fixture = mount();
    await show(fixture, ['left-1', 'right-1', 'right-2', 'left-2']);
    expect(played).toEqual([
      { id: 'left-1', delay: 0 },
      { id: 'right-1', delay: 40 },
      { id: 'right-2', delay: 80 },
      { id: 'left-2', delay: 40 },
    ]);
  });

  it('a linha que chega com os dados sobe uma vez; a que já estava não repete', async () => {
    const fixture = mount();
    expect(await show(fixture, ['r1', 'r2'])).toEqual(['r1', 'r2']);
    expect(await show(fixture, ['r1', 'r2', 'r3'])).toEqual(['r3']);
  });

  it.each(['pointerdown', 'keydown', 'click'])('depois de um %s, o que um filtro traz só aparece', async (type) => {
    const fixture = mount();
    document.dispatchEvent(new Event(type));
    expect(await show(fixture, ['r1'])).toEqual([]);
    expect(fixture.nativeElement.querySelector('[data-settled]')).not.toBeNull();
  });

  it('nada fica preso no elemento depois da subida: um menu `fixed` da linha abriria no lugar errado', () => {
    mount();
    expect(fills).toEqual(['backwards', 'backwards']);
  });

  it.each(['pointerdown', 'keydown', 'click'])(
    'um %s termina as subidas antes de a página responder a ele',
    (type) => {
      const fixture = mount();
      const card = (fixture.nativeElement as HTMLElement).querySelector('#a')!;
      document.body.append(fixture.nativeElement);
      let finished = -1;
      card.addEventListener(type, () => (finished = finish.mock.calls.length));
      card.dispatchEvent(new Event(type, { bubbles: true }));
      expect(finished).toBe(2);
      card.dispatchEvent(new Event(type, { bubbles: true }));
      expect(finish).toHaveBeenCalledTimes(2);
      fixture.nativeElement.remove();
    },
  );

  it.each([
    { name: 'o primeiro toque', end: () => document.dispatchEvent(new Event('pointerdown')) },
    { name: 'sair da tela', end: (fixture: ComponentFixture<Host>) => fixture.destroy() },
  ])('$name solta o observador, o relógio e os três ouvintes', ({ end }) => {
    vi.useFakeTimers();
    const added = vi.spyOn(document, 'addEventListener');
    const removed = vi.spyOn(document, 'removeEventListener');
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
    const fixture = mount();
    const ours = (spy: typeof added | typeof removed) =>
      spy.mock.calls.filter(([type]) => ['pointerdown', 'keydown', 'click'].includes(type)).map(([type, fn]) => [type, fn]);
    expect(ours(added)).toHaveLength(3);
    end(fixture);
    expect(ours(removed)).toEqual(ours(added));
    expect(disconnect).toHaveBeenCalled();
    expect(finish).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a entrada acaba sozinha: uma atualização mais tarde não anima', async () => {
    vi.useFakeTimers();
    const fixture = mount();
    vi.advanceTimersByTime(6000);
    expect(await show(fixture, ['r1'])).toEqual([]);
  });

  it('com movimento reduzido nada se mexe', async () => {
    stubMedia('reduced-motion');
    expect(await show(mount(), ['r1'])).toEqual([]);
  });

  it.each(LOOKS)('$look: só o visual novo se mexe', async ({ next }) => {
    const fixture = mount(next);
    expect(played.length > 0).toBe(next);
    expect(await show(fixture, ['r1'])).toEqual(next ? ['r1'] : []);
  });
});
