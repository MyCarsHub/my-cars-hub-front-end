import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { provideUiNextOn } from '../../../services/ui-next.testing';
import { drag, dropTopLayer, stubMedia, stubTopLayer } from '../bottom-sheet/sheet.testing';
import { ActionsMenu, MenuCoverSource } from './actions-menu';
import { MenuRound } from './menu-round';

const SETTLED_MS = 3000;
const TABLET = '48rem';

@Component({
  imports: [ActionsMenu, MenuRound],
  template: `
    <div data-card (click)="rowClicks.set(rowClicks() + 1)">
      <div data-row-picture><i id="thumb"></i></div>
      <a href="/ficha" id="link">Ficha</a>
      <span id="blank">livre</span>
      <app-actions-menu
        #menu
        label="Ações: TST-1B11"
        heading="Beatriz Modelo"
        subtitle="Hyundai HB20, TST-1B11"
        [cover]="cover()"
        [coverPicture]="picture"
        coverRow="r1"
      >
        <button type="button" menuRound="receipt" main id="round">Cobranças</button>
        <button type="button" role="menuitem" id="edit" (click)="picked.push('edit')">
          Editar
        </button>
      </app-actions-menu>
      <output>{{ menu.opened() }}</output>
    </div>
    <ng-template #picture let-row let-large="large"
      ><b id="big">{{ row }} {{ large }}</b></ng-template
    >
  `,
})
class Host {
  readonly cover = signal<MenuCoverSource | null>({ photo: null, color: 'Azul' });
  readonly rowClicks = signal(0);
  picked: string[] = [];
}

describe('ActionsMenu with a cover (boards FolhaAcoes, LuxoAcoes)', () => {
  let fixture: ComponentFixture<Host>;

  const $ = (selector: string): HTMLElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  const trigger = (): HTMLElement => $('[aria-haspopup="menu"]')!;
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
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    stubTopLayer();
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(216);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      return this.id === 'thumb' ? new DOMRect(16, 300, 76, 58) : new DOMRect(87, 30, 216, 216);
    });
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

  describe('on the phone', () => {
    beforeEach(() => start());

    it('one dialog with the record, the big picture and every item in one menu', () => {
      click(trigger());
      const dialog = $('[role="dialog"]')!;
      expect(dialog.getAttribute('aria-modal')).toBe('true');
      expect(dialog.querySelector('h2')!.textContent!.trim()).toBe('Beatriz Modelo');
      expect(dialog.textContent).toContain('Hyundai HB20, TST-1B11');
      expect($('#big')!.textContent).toBe('r1 true');
      expect(dialog.querySelectorAll('[role="menu"] [role="menuitem"]')).toHaveLength(2);
      expect($('output')!.textContent).toBe('true');
    });

    it('the colour of the register paints it', () => {
      click(trigger());
      expect($('app-menu-cover')!.style.getPropertyValue('--tin')).toBe('hsl(216 42% 33%)');
    });

    it('focus on the first action, arrows walk rounds and items, Escape gives the focus back', () => {
      click(trigger());
      expect(document.activeElement).toBe($('#round'));
      press('ArrowDown');
      expect(document.activeElement).toBe($('#edit'));
      press('Escape');
      expect($('[role="dialog"]')).toBeNull();
      expect(document.activeElement).toBe(trigger());
    });

    it("the row's picture is the one that grows: hidden while open, back at the end", () => {
      click(trigger());
      expect($('#thumb')!.style.visibility).toBe('hidden');
      click($('[data-testid="menu-cover-close"]')!);
      expect($('#thumb')!.style.visibility).toBe('');
      expect($('[data-testid="menu-cover"]')).toBeNull();
    });

    it('it goes back to the row before it leaves the page, already deaf to the finger', () => {
      click(trigger());
      $('[data-testid="menu-cover-close"]')!.click();
      fixture.detectChanges();
      vi.advanceTimersByTime(80);
      const ghost = $('[inert]')!;
      expect(ghost.querySelector('#big')).not.toBeNull();
      expect($('#thumb')!.style.visibility).toBe('hidden');
      wait();
      expect($('[inert]')).toBeNull();
    });

    it('an item runs once and closes it, and the row does not open', () => {
      click(trigger());
      click($('#edit')!);
      expect(fixture.componentInstance.picked).toEqual(['edit']);
      expect($('[role="dialog"]')).toBeNull();
      expect(fixture.componentInstance.rowClicks()).toBe(0);
    });

    it('pulled a little it stays; pulled far it goes back to the row', () => {
      click(trigger());
      drag(
        $('#big')!,
        [
          [100, 0],
          [150, 200],
          [152, 600],
        ],
        { releasedAt: 900 },
      );
      wait();
      expect($('[role="dialog"]')).not.toBeNull();
      drag($('#big')!, [
        [100, 0],
        [200, 100],
        [320, 200],
      ]);
      wait();
      expect($('[role="dialog"]')).toBeNull();
      expect($('#thumb')!.style.visibility).toBe('');
    });

    it('without a cover the sheet of always', () => {
      fixture.componentInstance.cover.set(null);
      fixture.detectChanges();
      click(trigger());
      expect($('app-menu-cover')).toBeNull();
      expect($('app-bottom-sheet')).not.toBeNull();
    });
  });

  describe('from the tablet up', () => {
    beforeEach(() => start(TABLET));
    const rightClick = (el: HTMLElement): MouseEvent => {
      const event = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 200,
        clientY: 120,
      });
      el.dispatchEvent(event);
      fixture.detectChanges();
      wait();
      return event;
    };

    it('a painted panel beside the dots, with the record above the menu', () => {
      click(trigger());
      expect($('[role="dialog"]')).toBeNull();
      const panel = $('[data-popup-panel]')!;
      expect(panel.textContent).toContain('Beatriz Modelo');
      expect($('[role="menu"]')!.textContent).not.toContain('Beatriz Modelo');
      expect(panel.style.width).toBe('316px');
      press('Escape');
      expect($('[role="menu"]')).toBeNull();
      expect(document.activeElement).toBe(trigger());
    });

    it('the panel is already visible when the first item takes the focus', () => {
      // A browser ignores focus() on what is hidden; jsdom does not, so the state is read here.
      let shown: string | undefined;
      const read = (event: Event): void => {
        if (!(event.target as Element).matches('[role="menuitem"]')) return;
        shown ??= $('[data-popup-panel]')!.parentElement!.style.visibility;
      };
      document.addEventListener('focusin', read);
      click(trigger());
      document.removeEventListener('focusin', read);
      expect(shown).toBe('visible');
      expect(document.activeElement).toBe($('#round'));
    });

    it('the right button on the row opens it at the pointer; on a link it is the browser menu', () => {
      expect(rightClick($('#link')!).defaultPrevented).toBe(false);
      expect($('[role="menu"]')).toBeNull();
      expect(rightClick($('#blank')!).defaultPrevented).toBe(true);
      expect($('[role="menu"]')).not.toBeNull();
      expect($('[data-popup-panel]')!.style.top).toBe('126px');
    });
  });
});
