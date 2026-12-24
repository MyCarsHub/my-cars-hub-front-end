import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { provideUiNextOn } from '../../../services/ui-next.testing';
import { BottomSheet } from '../bottom-sheet/bottom-sheet';
import {
  dropTopLayer,
  stubMedia,
  stubSheetHeight,
  stubTopLayer,
} from '../bottom-sheet/sheet.testing';
import { PopupMotion } from '../popup-motion/popup-motion';
import { ActionsMenu } from './actions-menu';

const SETTLED_MS = 2000;
const DESKTOP = '64rem';

@Component({
  imports: [ActionsMenu, BottomSheet],
  template: `
    <div (click)="rowClicks.set(rowClicks() + 1)">
      <app-actions-menu
        label="Ações: TST-1B11"
        [heading]="heading()"
        [subtitle]="subtitle()"
        [photo]="photo()"
        [page]="page()"
        [strong]="strong()"
      >
        <button type="button" role="menuitem" disabled id="blocked">
          Bloqueado <small id="why">motivo</small>
        </button>
        <button type="button" role="menuitem" id="edit" (click)="pick('edit')">Editar</button>
        <button type="button" role="menuitem" id="delete" (click)="stopAndAsk($event)">
          Excluir
        </button>
      </app-actions-menu>
    </div>
    @if (asking()) {
      <app-bottom-sheet title="Excluir?" [closable]="false" (closed)="asking.set(false)">
        <button type="button" id="yes">Sim</button>
      </app-bottom-sheet>
    }
  `,
})
class Host {
  readonly heading = signal<string | null>(null);
  readonly subtitle = signal<string | null>(null);
  readonly photo = signal<string | null>(null);
  readonly page = signal(false);
  readonly strong = signal(false);
  readonly asking = signal(false);
  readonly rowClicks = signal(0);
  picked: string[] = [];
  /** O menu ainda estava aberto quando o handler da tela rodou? */
  openDuringHandler: boolean | null = null;

  pick(name: string): void {
    this.picked.push(name);
    this.openDuringHandler = document.querySelector('[aria-expanded="true"]') !== null;
  }
  /** Como os handlers das listas: param o clique para a linha não abrir. */
  stopAndAsk(event: Event): void {
    event.stopPropagation();
    this.pick('delete');
    this.asking.set(true);
  }
}

describe('ActionsMenu no visual novo', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;

  const $ = (selector: string): HTMLElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  const trigger = (): HTMLElement => $('[aria-haspopup="menu"]')!;
  const menu = (): HTMLElement | null => $('[role="menu"]');
  const dialog = (): HTMLElement | null => $('[aria-modal]');
  const wait = (): void => {
    vi.advanceTimersByTime(SETTLED_MS);
    fixture.detectChanges();
  };
  const click = (el: HTMLElement): void => {
    el.click();
    fixture.detectChanges();
    wait();
  };
  const press = (key: string): void => {
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
    fixture.detectChanges();
    wait();
  };
  const start = (...media: string[]): void => {
    stubMedia(...media);
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    stubSheetHeight(400);
    stubTopLayer();
    TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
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

  describe('no celular', () => {
    beforeEach(() => start());

    it('abre na folha, com o rótulo de título e o foco no primeiro item que responde', () => {
      click(trigger());
      expect(dialog()!.contains(menu())).toBe(true);
      expect(dialog()!.querySelector('h2')!.textContent).toBe('Ações: TST-1B11');
      expect(dialog()!.querySelector('img')).toBeNull();
      expect(document.activeElement).toBe($('#edit'));
      expect(trigger().getAttribute('aria-controls')).toBe(menu()!.id);
    });

    it('com o registro, o topo da folha é a foto, o nome e a linha de apoio', () => {
      host.heading.set('Beatriz Modelo');
      host.subtitle.set('TST-1B11, Hyundai HB20');
      host.photo.set('data:image/gif;base64,R0lGODlhAQABAAAAACw=');
      fixture.detectChanges();
      click(trigger());
      const header = dialog()!.querySelector('header')!;
      expect(header.querySelector('h2')!.textContent).toBe('Beatriz Modelo');
      expect(header.querySelector('p')!.textContent).toBe('TST-1B11, Hyundai HB20');
      expect(header.querySelector('img')!.getAttribute('alt')).toBe('');
    });

    it('as setas andam entre os itens; Esc e Tab fecham e devolvem o foco', () => {
      for (const key of ['Escape', 'Tab']) {
        click(trigger());
        press('ArrowDown');
        expect(document.activeElement).toBe($('#delete'));
        press(key);
        expect(menu()).toBeNull();
        expect(document.activeElement).toBe(trigger());
      }
    });

    it('com o foco no X, o Esc ainda fecha', () => {
      click(trigger());
      $('[data-testid="bottom-sheet-close"]')!.focus();
      press('Escape');
      expect(menu()).toBeNull();
      expect(document.activeElement).toBe(trigger());
    });

    it('rolar a tela não fecha a folha', () => {
      click(trigger());
      window.dispatchEvent(new Event('scroll'));
      window.dispatchEvent(new Event('resize'));
      wait();
      expect(menu()).not.toBeNull();
    });

    it('o confirmar aberto por um item fica sozinho na tela e devolve o foco ao botão', () => {
      click(trigger());
      click($('#delete')!);
      expect(menu()).toBeNull();
      expect(document.activeElement).toBe($('#yes'));
      press('Escape');
      expect(host.asking()).toBe(false);
      expect(document.activeElement).toBe(trigger());
    });
  });

  it('no computador abre ao lado do botão, sem folha, e o Esc devolve o foco', () => {
    start(DESKTOP);
    click(trigger());
    expect(dialog()).toBeNull();
    expect(menu()!.className).toContain('fixed');
    expect(fixture.debugElement.query(By.directive(PopupMotion))?.nativeElement).toBe(menu());
    expect(document.activeElement).toBe($('#edit'));
    press('Escape');
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it('os três pontos são cheios, sem furo no meio', () => {
    start(DESKTOP);
    expect(trigger().querySelector('svg')!.getAttribute('fill')).toBe('currentColor');
  });

  it('o menu da página é um botão redondo cheio, com os pontos claros; o de uma linha não', () => {
    start(DESKTOP);
    expect(trigger().className).toContain('text-fg-subtle');
    expect(trigger().classList).not.toContain('bg-surface');
    host.page.set(true);
    fixture.detectChanges();
    for (const c of ['bg-surface', 'text-fg', 'w-11', 'h-11', 'next:rounded-full'])
      expect(trigger().classList, c).toContain(c);
    expect(trigger().classList).not.toContain('text-fg-subtle');
  });

  it('ao lado do X de um painel, os pontos têm a tinta cheia, sem virar o botão da página', () => {
    start(DESKTOP);
    host.strong.set(true);
    fixture.detectChanges();
    expect(trigger().classList).toContain('text-fg');
    expect(trigger().classList).not.toContain('text-fg-subtle');
    expect(trigger().classList).not.toContain('bg-surface');
  });

  describe.each([
    { name: 'folha', media: [] as string[] },
    { name: 'menu', media: [DESKTOP] },
  ])('escolher um item ($name)', ({ media }) => {
    beforeEach(() => {
      start(...media);
      click(trigger());
    });

    it('roda a ação uma vez, com o menu ainda aberto, e depois fecha', () => {
      click($('#edit')!);
      expect(host.picked).toEqual(['edit']);
      expect(host.openDuringHandler).toBe(true);
      expect(menu()).toBeNull();
      expect(host.rowClicks()).toBe(0);
    });

    it('fecha mesmo quando o handler para a propagação', () => {
      click($('#delete')!);
      expect(host.picked).toEqual(['delete']);
      expect(menu()).toBeNull();
    });

    it('item desligado não fecha, nem pelo motivo escrito nele', () => {
      $('#why')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      wait();
      expect(menu()).not.toBeNull();
    });
  });
});
