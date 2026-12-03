import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { beforeEach, describe, expect, it } from 'vitest';
import { ActionsMenu } from './actions-menu';

@Component({
  imports: [ActionsMenu],
  template: `
    <div (click)="rowClicks.set(rowClicks() + 1)" data-testid="row">
      <app-actions-menu label="Mais ações">
        <button type="button" role="menuitem" data-testid="edit" (click)="picked.set('edit')">
          Editar
        </button>
        <button type="button" role="menuitem" disabled data-testid="blocked">Bloqueado</button>
        <button type="button" role="menuitem" data-testid="delete" (click)="picked.set('delete')">
          Excluir
        </button>
      </app-actions-menu>
    </div>
  `,
})
class HostComponent {
  readonly picked = signal<string | null>(null);
  readonly rowClicks = signal(0);
}

function trigger(fixture: ComponentFixture<HostComponent>): HTMLButtonElement {
  return fixture.debugElement.query(By.css('button[aria-haspopup="menu"]')).nativeElement;
}

function menu(fixture: ComponentFixture<HostComponent>): HTMLElement | null {
  return fixture.debugElement.query(By.css('[role="menu"]'))?.nativeElement ?? null;
}

function item(fixture: ComponentFixture<HostComponent>, testId: string): HTMLElement {
  return fixture.debugElement.query(By.css(`[data-testid="${testId}"]`)).nativeElement;
}

describe('ActionsMenu', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  it('starts closed with correct ARIA on the trigger', () => {
    const btn = trigger(fixture);
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(btn.getAttribute('aria-haspopup')).toBe('menu');
    expect(btn.getAttribute('aria-label')).toBe('Mais ações');
    expect(btn.getAttribute('aria-controls')).toBeNull();
    expect(menu(fixture)).toBeNull();
  });

  it('opens on click and wires aria-controls to the menu id', () => {
    const btn = trigger(fixture);
    btn.click();
    fixture.detectChanges();

    const panel = menu(fixture);
    expect(panel).not.toBeNull();
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(btn.getAttribute('aria-controls')).toBe(panel?.id);
    expect(panel?.getAttribute('aria-labelledby')).toBe(btn.id);
  });

  it('closes when the trigger is clicked again', () => {
    const btn = trigger(fixture);
    btn.click();
    fixture.detectChanges();
    btn.click();
    fixture.detectChanges();

    expect(menu(fixture)).toBeNull();
    expect(btn.getAttribute('aria-expanded')).toBe('false');
  });

  it('renders the panel as fixed and clamped inside the viewport (no clipping/overflow)', () => {
    trigger(fixture).click();
    fixture.detectChanges();

    const panel = menu(fixture) as HTMLElement;
    const style = panel.style;
    // Tailwind utilities are not compiled in jsdom, so assert the class itself.
    expect(panel.classList.contains('fixed')).toBe(true);
    expect(parseFloat(style.left)).toBeGreaterThanOrEqual(0);
    expect(parseFloat(style.left) + parseFloat(style.width)).toBeLessThanOrEqual(window.innerWidth);
    expect(parseFloat(style.top)).toBeGreaterThanOrEqual(0);
    expect(parseFloat(style.maxHeight)).toBeGreaterThan(0);
  });

  it('inside a transformed ancestor (bottom sheet panel) the panel is offset by that ancestor', () => {
    const row = fixture.debugElement.query(By.css('[data-testid="row"]')).nativeElement as HTMLElement;
    row.style.transform = 'translate3d(0, 0, 0)';
    row.getBoundingClientRect = () => ({ top: 300, left: 20, right: 380, bottom: 800, width: 360, height: 500, x: 20, y: 300, toJSON: () => ({}) }) as DOMRect;
    const btn = trigger(fixture);
    btn.getBoundingClientRect = () => ({ top: 400, left: 300, right: 344, bottom: 444, width: 44, height: 44, x: 300, y: 400, toJSON: () => ({}) }) as DOMRect;
    btn.click();
    fixture.detectChanges();
    // Viewport top would be 444 + 6 = 450; relative to the sheet's corner (300) it is 150.
    expect(parseFloat(menu(fixture)!.style.top)).toBe(150);
  });

  it('without a transformed ancestor the panel keeps viewport coordinates', () => {
    const btn = trigger(fixture);
    btn.getBoundingClientRect = () => ({ top: 400, left: 300, right: 344, bottom: 444, width: 44, height: 44, x: 300, y: 400, toJSON: () => ({}) }) as DOMRect;
    btn.click();
    fixture.detectChanges();
    expect(parseFloat(menu(fixture)!.style.top)).toBe(450);
  });

  /**
   * Stacking contract. `<button>` is `display: inline-block` by default and the
   * Angular compiler strips the whitespace between projected nodes, so items
   * with no display class had NO soft-wrap opportunity and laid out SIDE BY
   * SIDE, blowing past the panel width (horizontal scrollbar, items off-view).
   *
   * The host fixture above projects bare `<button role="menuitem">` with no
   * classes at all — exactly the shape that broke. The rule lives on the panel
   * so no consumer has to remember `flex`/`block` on every button.
   */
  it('stacks projected items vertically even when they carry no display class', () => {
    trigger(fixture).click();
    fixture.detectChanges();

    const panel = menu(fixture) as HTMLElement;
    // Tailwind utilities are not compiled in jsdom, so assert the class itself.
    expect(panel.classList.contains('flex')).toBe(true);
    expect(panel.classList.contains('flex-col')).toBe(true);

    // Blockification only reaches DIRECT children of the flex container, so the
    // items must not be wrapped in an intermediate element.
    const items = Array.from(panel.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    expect(items.length).toBeGreaterThan(1);
    for (const projected of items) {
      expect(projected.classList.contains('flex') || projected.className === '').toBe(true);
      expect(projected.parentElement).toBe(panel);
    }
  });

  /**
   * Flex items shrink by default. Without this, a menu taller than the computed
   * `max-height` would squash its items instead of scrolling — measured in a
   * real browser, an item whose label wraps to two lines collapsed from 64px to
   * its 44px `min-h` floor, clipping the second line.
   */
  it('keeps items from shrinking when the menu is taller than max-height', () => {
    trigger(fixture).click();
    fixture.detectChanges();

    expect((menu(fixture) as HTMLElement).classList.contains('[&>*]:shrink-0')).toBe(true);
  });

  it('focuses the first enabled item on open', () => {
    trigger(fixture).click();
    fixture.detectChanges();

    expect(document.activeElement).toBe(item(fixture, 'edit'));
  });

  it('moves focus with arrow keys and skips disabled items', () => {
    const btn = trigger(fixture);
    btn.click();
    fixture.detectChanges();

    const panel = menu(fixture) as HTMLElement;
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(item(fixture, 'delete'));

    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(item(fixture, 'edit'));

    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(document.activeElement).toBe(item(fixture, 'delete'));

    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(document.activeElement).toBe(item(fixture, 'edit'));
  });

  it('closes on Escape and returns focus to the trigger', () => {
    const btn = trigger(fixture);
    btn.click();
    fixture.detectChanges();

    (menu(fixture) as HTMLElement).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    fixture.detectChanges();

    expect(menu(fixture)).toBeNull();
    expect(document.activeElement).toBe(btn);
  });

  it('closes on Tab and returns focus to the trigger', () => {
    const btn = trigger(fixture);
    btn.click();
    fixture.detectChanges();

    (menu(fixture) as HTMLElement).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }),
    );
    fixture.detectChanges();

    expect(menu(fixture)).toBeNull();
    expect(document.activeElement).toBe(btn);
  });

  it('closes after an item is activated and forwards the item action', () => {
    trigger(fixture).click();
    fixture.detectChanges();

    item(fixture, 'delete').click();
    fixture.detectChanges();

    expect(fixture.componentInstance.picked()).toBe('delete');
    expect(menu(fixture)).toBeNull();
  });

  it('closes on an outside pointerdown', () => {
    trigger(fixture).click();
    fixture.detectChanges();

    document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    fixture.detectChanges();

    expect(menu(fixture)).toBeNull();
  });

  it('does not leak clicks to the surrounding clickable row', () => {
    const btn = trigger(fixture);
    btn.click();
    fixture.detectChanges();
    item(fixture, 'edit').click();
    fixture.detectChanges();

    expect(fixture.componentInstance.rowClicks()).toBe(0);
  });

  it('opens with ArrowDown from the trigger', () => {
    const btn = trigger(fixture);
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    fixture.detectChanges();

    expect(menu(fixture)).not.toBeNull();
    expect(document.activeElement).toBe(item(fixture, 'edit'));
  });

  it('returns focus to the trigger after an item is chosen', () => {
    trigger(fixture).click();
    fixture.detectChanges();
    item(fixture, 'edit').click();
    fixture.detectChanges();

    expect(menu(fixture)).toBeNull();
    expect(document.activeElement).toBe(trigger(fixture));
  });

  it('returns focus to the trigger when closed by an outside click with focus inside the panel', () => {
    trigger(fixture).click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(item(fixture, 'edit'));

    document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    fixture.detectChanges();

    expect(menu(fixture)).toBeNull();
    expect(document.activeElement).toBe(trigger(fixture));
  });
});
