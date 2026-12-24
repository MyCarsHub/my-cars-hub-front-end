import { CUSTOM_ELEMENTS_SCHEMA, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { provideUiNextOn } from '../../../services/ui-next.testing';
import { ScrollLock } from '../overlay/scroll-lock.service';
import { BottomSheet } from './bottom-sheet';
import { PageRecede } from './page-recede';
import type { SheetShape } from './sheet-look';
import { drag, dropTopLayer, stubMedia, stubSheetHeight, stubTopLayer } from './sheet.testing';

const HEIGHT = 600;
/** Mais que qualquer mola daqui. */
const SETTLED_MS = 2000;

/** A folha dentro de outro componente, que sai junto com ela. */
@Component({
  selector: 'app-wrapped-sheet',
  imports: [BottomSheet],
  template: `<app-bottom-sheet title="Embrulhada"><button type="button">x</button></app-bottom-sheet>`,
})
class WrappedSheet {}

@Component({
  imports: [BottomSheet, WrappedSheet],
  // O `app-shell` aqui é só a moldura que recua; o componente inteiro traria o app junto.
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <app-shell><div id="frame"><div data-main-scroller></div></div></app-shell>
    <button type="button" id="opener">abrir</button>
    @if (first()) {
      <app-bottom-sheet
        title="Primeiro"
        subtitle="Explica o primeiro"
        [busy]="busy()"
        [comesBack]="refuses()"
        [shape]="shape()"
        [inPlace]="inPlace()"
        (closed)="close()"
      >
        <button type="button" id="a">a</button>
        <div id="list" style="overflow-y: auto"><button type="button" id="row">linha</button></div>
        <div sheetFooter><button type="button" id="z">z</button></div>
      </app-bottom-sheet>
    }
    @if (second()) {
      <app-bottom-sheet title="Segundo" dialogRole="alertdialog" [closable]="false" (closed)="second.set(false)">
        <button type="button" id="b">b</button>
      </app-bottom-sheet>
    }
    @if (loose()) { <app-wrapped-sheet /> }
    <div data-sheet-home>@if (homed()) { <app-wrapped-sheet /> }</div>
  `,
})
class Host {
  readonly first = signal(false);
  readonly second = signal(false);
  readonly loose = signal(false);
  readonly homed = signal(false);
  readonly busy = signal(false);
  readonly refuses = signal(false);
  readonly shape = signal<SheetShape>('sheet');
  readonly inPlace = signal(false);
  closed = 0;
  close(): void {
    this.closed++;
    if (!this.refuses()) this.first.set(false);
  }
}

describe('BottomSheet no visual novo', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;

  const root = (): HTMLElement => fixture.nativeElement;
  const $ = (selector: string): HTMLElement => root().querySelector<HTMLElement>(selector)!;
  const dialogs = (): HTMLElement[] => [...root().querySelectorAll<HTMLElement>('[aria-modal]')];
  const press = (key: string, shiftKey = false): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true });
    (document.activeElement ?? document.body).dispatchEvent(event);
    return event;
  };
  const wait = (ms: number): void => {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  };
  const show = (which: 'first' | 'second' | 'loose' | 'homed'): void => {
    host[which].set(true);
    fixture.detectChanges();
  };
  const open = (which: 'first' | 'second' | 'loose' | 'homed' = 'first'): void => {
    show(which);
    wait(SETTLED_MS);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    stubMedia();
    stubSheetHeight(HEIGHT);
    TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    fixture.detectChanges();
    $('#opener').focus();
  });

  afterEach(() => {
    fixture.destroy();
    vi.advanceTimersByTime(SETTLED_MS);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    dropTopLayer();
    document.body.removeAttribute('style');
  });

  it('é um diálogo modal com nome e descrição; o confirmar é um alertdialog', () => {
    open();
    open('second');
    const [first, second] = dialogs();

    expect(first.getAttribute('role')).toBe('dialog');
    expect($('#' + first.getAttribute('aria-labelledby')).textContent).toBe('Primeiro');
    expect($('#' + first.getAttribute('aria-describedby')).textContent).toBe('Explica o primeiro');
    expect(second.getAttribute('role')).toBe('alertdialog');
    expect(second.hasAttribute('aria-describedby')).toBe(false);
  });

  it('sobe da borda e para sem transform, com a página escurecida', () => {
    show('first');
    const [panel] = dialogs();
    expect(panel.style.transform).toBe(`translate3d(0, ${HEIGHT + 36}px, 0)`);

    wait(SETTLED_MS);
    expect(panel.style.transform).toBe('');
    expect(Number($('[aria-hidden]').style.opacity)).toBeGreaterThan(0.5);
  });

  it('do tablet para cima cresce no centro, sem subir da borda', () => {
    stubMedia('48rem');
    show('first');
    expect(dialogs()[0].style.transform).toContain('scale(0.93)');
    expect(dialogs()[0].style.opacity).toBe('0');
    wait(SETTLED_MS);
    expect(dialogs()[0].style.opacity).toBe('');
  });

  it('movimento reduzido: já nasce no lugar e fecha sem esperar', () => {
    stubMedia('reduce');
    show('first');
    expect(dialogs()[0].style.transform).toBe('');

    press('Escape');
    fixture.detectChanges();
    expect(host.closed).toBe(1);
    expect(dialogs()).toHaveLength(0);
  });

  describe('foco', () => {
    it('entra no primeiro controle do conteúdo e volta para quem abriu', () => {
      open();
      expect(document.activeElement).toBe($('#a'));

      press('Escape');
      wait(SETTLED_MS);
      expect(host.closed).toBe(1);
      expect(document.activeElement).toBe($('#opener'));
    });

    it('Tab no último volta ao primeiro e Shift+Tab no primeiro vai ao último', () => {
      open();
      $('#z').focus();
      const focus = vi.spyOn(HTMLElement.prototype, 'focus');
      expect(press('Tab').defaultPrevented).toBe(true);
      // Sem `preventScroll`: o controle pode estar fora do que se vê da folha.
      expect(focus.mock.calls).toEqual([[undefined]]);
      focus.mockRestore();
      expect(document.activeElement?.getAttribute('data-testid')).toBe('bottom-sheet-close');

      expect(press('Tab', true).defaultPrevented).toBe(true);
      expect(document.activeElement).toBe($('#z'));
    });

    it('com o foco perdido na página, o Tab volta para dentro', () => {
      open();
      (document.activeElement as HTMLElement).blur();
      press('Tab');
      expect(dialogs()[0].contains(document.activeElement)).toBe(true);
    });
  });

  describe('dois popups', () => {
    it('o Esc fecha só o de cima', () => {
      open();
      open('second');

      press('Escape');
      wait(SETTLED_MS);
      expect(host.second()).toBe(false);
      expect(host.first()).toBe(true);
      expect(document.activeElement).toBe($('#a'));

      press('Escape');
      wait(SETTLED_MS);
      expect(host.first()).toBe(false);
    });

    it.each([
      ['o de cima primeiro', ['second', 'first']],
      ['o de baixo primeiro', ['first', 'second']],
    ] as const)('fechando %s, a página volta a rolar e o foco volta para quem abriu', (_, order) => {
      document.body.style.overflow = 'auto';
      open();
      open('second');
      expect(document.body.style.overflow).toBe('hidden');

      host[order[0]].set(false);
      wait(SETTLED_MS);
      expect(document.body.style.overflow).toBe('hidden');
      expect(dialogs()[0].contains(document.activeElement)).toBe(true);

      host[order[1]].set(false);
      wait(SETTLED_MS);
      expect(document.body.style.overflow).toBe('auto');
      expect(document.activeElement).toBe($('#opener'));
    });

    it('o de baixo recua e volta', () => {
      open();
      open('second');
      expect(dialogs()[0].style.transform).toContain('scale(0.95)');

      press('Escape');
      wait(SETTLED_MS);
      expect(dialogs()[0].style.transform).toBe('');
    });
  });

  it('inPlace: aparece onde fica, sem subir, e o Fechar no meio da entrada ainda desce a folha', () => {
    host.inPlace.set(true);
    show('first');
    wait(48);
    const panel = dialogs()[0];
    expect(Number(panel.style.opacity)).toBeGreaterThan(0);
    expect(panel.style.transform).toBe('');
    press('Escape');
    wait(48);
    expect(panel.style.opacity).toBe('');
    expect(panel.style.transform).toContain('translate3d');
    wait(SETTLED_MS);
    expect(host.closed).toBe(1);
  });

  describe('dedo', () => {
    const header = (): HTMLElement => $('[data-sheet-handle]');
    const y = (): number => Number(/translate3d\(0, (-?[\d.]+)px/.exec(dialogs()[0].style.transform)?.[1] ?? 0);

    it('puxou pouco e devagar: volta', () => {
      open();
      drag(header(), [[100, 0], [120, 100], [180, 600]]);
      expect(y()).toBeCloseTo(60);
      wait(SETTLED_MS);
      expect(y()).toBe(0);
      expect(host.closed).toBe(0);
    });

    it('puxou pouco mas com velocidade: fecha', () => {
      open();
      drag(header(), [[100, 0], [120, 16], [160, 32], [200, 48]]);
      wait(SETTLED_MS);
      expect(host.closed).toBe(1);
    });

    it('passou do meio e parou antes de soltar: fecha', () => {
      open();
      drag(header(), [[100, 0], [120, 100], [480, 900]], { releasedAt: 1500 });
      wait(SETTLED_MS);
      expect(host.closed).toBe(1);
    });

    it('para cima resiste: anda bem menos que o dedo e volta', () => {
      open();
      drag(header(), [[500, 0], [490, 50], [290, 600]]);
      expect(y()).toBeLessThan(-40);
      expect(y()).toBeGreaterThan(-110);
      wait(SETTLED_MS);
      expect(y()).toBe(0);
      expect(host.closed).toBe(0);
    });

    it('com uma ação em voo o dedo só sente o elástico', () => {
      open();
      host.busy.set(true);
      fixture.detectChanges();
      drag(header(), [[100, 0], [120, 16], [500, 64]]);
      expect(y()).toBeLessThan(150);
      wait(SETTLED_MS);
      expect(host.closed).toBe(0);
      expect(y()).toBe(0);
    });

    it('no corpo só arrasta com a rolagem no topo; no meio dela, rola', () => {
      open();
      const list = $('#list');
      vi.spyOn(list, 'scrollHeight', 'get').mockReturnValue(900);
      vi.spyOn(list, 'clientHeight', 'get').mockReturnValue(300);

      list.scrollTop = 40;
      drag($('#row'), [[100, 0], [140, 16], [200, 32]]);
      expect(y()).toBe(0);

      list.scrollTop = 0;
      drag($('#row'), [[100, 0], [140, 16], [200, 32]]);
      expect(y()).toBeGreaterThan(0);
    });

    it('soltar em cima de um botão não o aciona', () => {
      open();
      const clicked = vi.fn();
      $('#a').addEventListener('click', clicked);
      drag($('#a'), [[100, 0], [140, 200], [150, 600]]);
      $('#a').click();
      expect(clicked).not.toHaveBeenCalled();

      wait(SETTLED_MS);
      $('#a').click();
      expect(clicked).toHaveBeenCalledTimes(1);
    });

    it('do tablet para cima o dedo não arrasta o diálogo', () => {
      stubMedia('48rem');
      open();
      drag(header(), [[100, 0], [160, 16], [300, 48]]);
      expect(dialogs()[0].style.transform).toBe('');
    });
  });

  it('tirado da tela na hora por quem usa: sai como fantasma, inerte, e devolve foco e rolagem já', () => {
    open();
    host.first.set(false);
    fixture.detectChanges();

    const ghost = $('[inert]');
    expect(ghost.textContent).toContain('Explica o primeiro');
    expect(ghost.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe($('#opener'));
    expect(TestBed.inject(ScrollLock).count()).toBe(0);

    wait(SETTLED_MS);
    expect($('[inert]')).toBeNull();
    expect(host.closed).toBe(0);
  });

  it('dentro de outro componente, só sai como fantasma quem marcou `data-sheet-home`', () => {
    open('loose');
    host.loose.set(false);
    fixture.detectChanges();
    expect($('[inert]')).toBeNull();

    open('homed');
    host.homed.set(false);
    fixture.detectChanges();
    // Volta dentro de uma cópia vazia do pai: é nele que o estilo de `:host` se prende.
    expect($('[data-sheet-home] > app-wrapped-sheet > [inert]').textContent).toContain('Embrulhada');
    wait(SETTLED_MS);
    expect($('[data-sheet-home]').children).toHaveLength(0);
  });

  it('dispensada, a folha não aceita mais toque; recusado o fechamento, volta a aceitar', () => {
    host.refuses.set(true);
    open();
    const tapped = vi.fn();
    $('#z').addEventListener('click', tapped);
    $('#z').focus();

    press('Escape');
    expect(dialogs()[0].hasAttribute('inert')).toBe(true);
    $('#z').click();
    expect(tapped).not.toHaveBeenCalled();

    wait(SETTLED_MS);
    wait(SETTLED_MS);
    expect(dialogs()[0].hasAttribute('inert')).toBe(false);
    $('#z').click();
    expect(tapped).toHaveBeenCalledTimes(1);
  });

  it('o popup aberto na resposta ao fechamento devolve o foco para dentro da folha', () => {
    host.refuses.set(true);
    open();
    $('#z').focus();
    press('Escape');
    // O navegador tira o foco do que ficou inerte; o jsdom não.
    $('#z').blur();
    wait(SETTLED_MS);
    open('second');
    press('Escape');
    wait(SETTLED_MS);
    expect(host.second()).toBe(false);
    expect(document.activeElement).toBe($('#z'));
  });

  it('quem usa recusou fechar: a folha volta, em vez de ficar invisível por cima da página', () => {
    host.refuses.set(true);
    open();
    press('Escape');
    wait(SETTLED_MS);
    expect(host.closed).toBe(1);
    wait(SETTLED_MS);
    expect(dialogs()[0].style.transform).toBe('');

    // E continua viva: fecha de novo quando deixarem.
    host.refuses.set(false);
    fixture.detectChanges();
    press('Escape');
    wait(SETTLED_MS);
    expect(dialogs()).toHaveLength(0);
  });

  describe('camada do topo', () => {
    it('a página recua com a folha e volta ao que era', () => {
      stubTopLayer();
      document.body.style.backgroundColor = 'red';
      open();
      expect($('#frame').style.transform).toContain('scale(0.928)');
      expect(document.body.style.backgroundColor).not.toBe('red');

      press('Escape');
      wait(SETTLED_MS);
      expect($('#frame').getAttribute('style') ?? '').toBe('');
      expect(document.body.style.backgroundColor).toBe('red');
    });

    it('a folha que abre com a página recuada nasce com ela no lugar, e a página segue recuada', () => {
      stubTopLayer();
      open();
      const born: string[] = [];
      const raise = HTMLElement.prototype.showPopover;
      vi.spyOn(HTMLElement.prototype, 'showPopover').mockImplementation(function (this: HTMLElement) {
        born.push($('#frame').style.transform);
        raise.call(this);
      });
      show('second');

      expect(born).toEqual(['']);
      expect($('#frame').style.transform).toContain('scale(0.928)');
      const layer = dialogs()[1].closest<HTMLElement>('[popover]')!;
      expect(layer.style.display).toBe('');
      expect(layer.contains(document.activeElement)).toBe(true);
    });

    it('se a folha não sobe, a página volta para onde estava e a folha não fica escondida', () => {
      const frame = $('#frame');
      const recede = new PageRecede(document);
      const layer = document.createElement('div');
      recede.to(1);
      const moved = frame.style.transform;
      expect(moved).toContain('scale(');
      const failing = () => {
        throw new Error('não subiu');
      };
      expect(() => recede.whileInPlace(layer, failing)).toThrow('não subiu');
      expect(frame.style.transform).toBe(moved);
      expect(layer.style.display).toBe('');
      recede.to(0);
    });

    it('o alerta cresce no centro também no celular, sem arrastar nem recuar a página', () => {
      stubTopLayer();
      host.shape.set('alert');
      show('first');
      expect(dialogs()[0].style.transform).toContain('scale(0.93)');

      wait(SETTLED_MS);
      expect($('#frame').style.transform).toBe('');
      drag($('[data-sheet-handle]'), [[100, 0], [160, 16], [300, 48]]);
      expect(dialogs()[0].style.transform).toBe('');
    });

    it('sem suporte, a página fica parada: recuar levaria a folha junto', () => {
      open();
      expect($('#frame').style.transform).toBe('');
    });

    it('o visualizador de documentos aberto por cima não fica embaixo da folha', () => {
      const top = stubTopLayer();
      open();
      expect(top).toHaveLength(1);

      const closeViewer = TestBed.inject(ScrollLock).hold();
      TestBed.tick();
      expect(top).toHaveLength(0);
      expect($('#frame').style.transform).toBe('');
      press('Escape');
      wait(SETTLED_MS);
      expect(host.closed).toBe(0);

      closeViewer();
      TestBed.tick();
      expect(top).toHaveLength(1);
      expect($('#frame').style.transform).toContain('scale(0.928)');
    });
  });
});
