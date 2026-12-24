import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOOKS, lookProviders } from '../../../services/ui-next.testing';
import { stubMedia } from '../bottom-sheet/sheet.testing';
import { PopupMotion } from './popup-motion';

@Component({
  imports: [PopupMotion],
  template: `
    <button #from id="from" (click)="open.set(true)">Abrir</button>
    @if (open()) {
      <div
        appPopupMotion="popup"
        [popupFrom]="fromButton() ? from : null"
        id="layer"
        role="dialog"
        class="layer"
        [style.position]="position()"
      >
        <div data-popup-veil></div>
        <div data-popup-panel aria-modal="true" role="dialog" id="inside">Conteúdo</div>
      </div>
    }
  `,
})
class Host {
  readonly open = signal(true);
  readonly fromButton = signal(false);
  readonly position = signal('fixed');
}

@Component({
  selector: 'app-shell-stub',
  imports: [PopupMotion],
  template: `
    @if (open()) {
      <div appPopupMotion="popup" class="layer" style="position: fixed"><ng-content /></div>
    }
  `,
})
class Shell {
  readonly open = signal(true);
}

/** O conteúdo projetado é um só: o Angular o põe de volta na próxima abertura. */
@Component({
  imports: [Shell],
  template: `
    <app-shell-stub>
      <label for="day">Dia</label>
      <input id="day" aria-describedby="day-error" />
      <p id="day-error">Escolha o dia</p>
    </app-shell-stub>
  `,
})
class ProjectedForm {
  readonly shell = viewChild.required(Shell);
}

interface Played {
  readonly part: string;
  readonly frames: Keyframe[];
  readonly options: KeyframeAnimationOptions;
}

let played: Played[];
let release: (() => void)[];

/** O jsdom não anima: anota o que foi pedido e só termina quando o teste manda. */
function stubAnimate(): void {
  played = [];
  release = [];
  Object.assign(HTMLElement.prototype, {
    animate(this: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
      played.push({ part: Object.keys(this.dataset)[0] ?? 'layer', frames, options });
      return { finished: new Promise<void>((done) => release.push(done)) };
    },
  });
}

/** Onde cada peça está: o jsdom não mede. */
function place(panel: Partial<DOMRect>, button: Partial<DOMRect> = {}): void {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const base = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    return { ...base, ...(this.id === 'from' ? button : panel) } as DOMRect;
  });
}

function mount(next = true, fromButton = false): ComponentFixture<Host> {
  TestBed.configureTestingModule({ providers: [...lookProviders(next)] });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.fromButton.set(fromButton);
  document.body.append(fixture.nativeElement);
  fixture.detectChanges();
  return fixture;
}

const layers = (): NodeListOf<Element> => document.querySelectorAll('.layer');

describe('PopupMotion', () => {
  beforeEach(() => {
    stubAnimate();
    stubMedia();
    vi.stubGlobal('innerWidth', 1440);
    vi.stubGlobal('innerHeight', 900);
    place({ left: 500, top: 200, right: 940, bottom: 700, width: 440, height: 500 });
  });
  afterEach(async () => {
    // Antes de o `animate` de mentira sair: destruir a tela ainda pede a saída, e o que sai volta
    // para a página numa microtarefa.
    TestBed.resetTestingModule();
    await Promise.resolve();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(HTMLElement.prototype, 'animate');
    layers().forEach((one) => one.remove());
  });

  it('no computador cresce do centro, e nada fica preso no painel', () => {
    mount();
    const [veil, panel] = played;
    expect(veil).toMatchObject({ part: 'popupVeil', frames: [{ opacity: 0 }, {}] });
    expect(panel.part).toBe('popupPanel');
    expect(panel.frames[0]['transform']).toContain('scale(0.94)');
    expect(panel.options.fill).toBeUndefined();
    expect(document.querySelector<HTMLElement>('[data-popup-panel]')!.style.transform).toBe('');
  });

  it('encostado embaixo e largo, sobe como folha', () => {
    vi.stubGlobal('innerWidth', 390);
    vi.stubGlobal('innerHeight', 844);
    place({ left: 0, top: 300, right: 390, bottom: 844, width: 390, height: 544 });
    mount();
    expect(played[1].frames[0]).toEqual({ transform: 'translateY(calc(100% + 24px))' });
  });

  it('com o botão, nasce dele: em cima ou embaixo', () => {
    const panel = { left: 1000, top: 60, right: 1440, bottom: 560, width: 420, height: 500 };
    place(panel, { left: 1380, top: 10, width: 40, height: 40 });
    mount(true, true);
    const el = document.querySelector<HTMLElement>('[data-popup-panel]')!;
    expect(el.style.transformOrigin).toBe('400px 0px');
    expect(played[1].frames[0]['transform']).toBe('scale(0.88)');
  });

  it('fechado, sai como fantasma: sem id, sem papel e inerte, e some no fim', async () => {
    const fixture = mount();
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    const [ghost] = layers();
    expect(ghost.hasAttribute('inert')).toBe(true);
    expect(ghost.id).toBe('');
    expect((ghost as HTMLElement).style.pointerEvents).toBe('none');
    expect(document.querySelector('[role=dialog]')).toBeNull();
    expect(played.slice(2).map((one) => one.options.fill)).toEqual(['forwards', 'forwards']);
    release.forEach((done) => done());
    await new Promise((done) => setTimeout(done));
    expect(layers()).toHaveLength(0);
  });

  it('o que estava rolado sai rolado', () => {
    const fixture = mount();
    const panel = document.querySelector<HTMLElement>('[data-popup-panel]')!;
    panel.scrollTop = 120;
    panel.dispatchEvent(new Event('scroll'));
    panel.scrollTop = 0;
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    expect(layers()[0].contains(panel)).toBe(true);
    expect(panel.scrollTop).toBe(120);
  });

  it('um popup no fluxo da página não anima: a cópia dele empurraria o que está em volta', () => {
    TestBed.configureTestingModule({ providers: [...lookProviders(true)] });
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.position.set('static');
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    expect(played).toHaveLength(0);
    expect(layers()).toHaveLength(0);
  });

  it.each([
    { name: 'a página saiu numa navegação (sair, trocar de empresa): a cópia sai junto', navigating: true, left: 0 },
    { name: 'só o componente que o embrulhava saiu: a cópia vai para quem ficou', navigating: false, left: 1 },
  ])('$name', async ({ navigating, left }) => {
    const outer = document.createElement('div');
    document.body.append(outer);
    TestBed.configureTestingModule({
      providers: [
        ...lookProviders(true),
        { provide: Router, useValue: { currentNavigation: () => (navigating ? {} : null) } },
      ],
    });
    const fixture = TestBed.createComponent(Host);
    outer.append(fixture.nativeElement);
    fixture.detectChanges();
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    fixture.nativeElement.remove();
    await Promise.resolve();
    expect(outer.querySelectorAll('.layer')).toHaveLength(left);
    outer.remove();
  });

  it('um formulário projetado, fechado e aberto de novo, continua ligado aos rótulos e ao erro', async () => {
    TestBed.configureTestingModule({ providers: [...lookProviders(true)] });
    const fixture = TestBed.createComponent(ProjectedForm);
    document.body.append(fixture.nativeElement);
    const toggle = (open: boolean): void => {
      fixture.componentInstance.shell().open.set(open);
      fixture.detectChanges();
    };
    fixture.detectChanges();
    toggle(false);
    release.forEach((done) => done());
    await new Promise((done) => setTimeout(done));
    toggle(true);
    const label = document.querySelector<HTMLLabelElement>('.layer label')!;
    const field = document.querySelector<HTMLInputElement>('.layer input')!;
    expect(field.id).toBe('day');
    expect(label.control).toBe(field);
    expect(document.getElementById(field.getAttribute('aria-describedby')!)?.textContent).toBe('Escolha o dia');
  });

  it('aberto de novo antes de o outro sair, o novo é o único diálogo', () => {
    const fixture = mount();
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    expect(layers()).toHaveLength(2);
    expect(document.querySelectorAll('#layer')).toHaveLength(1);
  });

  it('com movimento reduzido não anima e sai na hora', () => {
    stubMedia('reduced-motion');
    const fixture = mount();
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    expect(played).toHaveLength(0);
    expect(layers()).toHaveLength(0);
  });

  it.each(LOOKS)('$look: só o visual novo se mexe', ({ next }) => {
    const fixture = mount(next);
    expect(played.length > 0).toBe(next);
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    expect(layers()).toHaveLength(next ? 1 : 0);
  });
});
