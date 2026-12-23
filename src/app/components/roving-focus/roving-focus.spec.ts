import { Component, Type, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { provideUiNextOn } from '../../services/ui-next.testing';
import { PillTabs } from '../core/pill-tabs/pill-tabs';
import { SegmentedTabs } from '../core/segmented-tabs/segmented-tabs';
import { FilterChipGroup } from '../filter-chip-group/filter-chip-group';
import { SegmentedToggle } from '../segmented-toggle/segmented-toggle';

/** O que o teclado faz é o mesmo nos quatro seletores e nos dois visuais. */
class Base {
  readonly options = [
    { value: 'a', label: 'A' },
    { value: 'b', label: 'B' },
    { value: 'c', label: 'C' },
  ];
  readonly value = signal('a');
  readonly spy = vi.fn();
  pick(value: string): void {
    this.spy(value);
    this.value.set(value);
  }
}

@Component({
  imports: [FilterChipGroup],
  template: `<app-filter-chip-group
    [options]="options"
    [value]="value()"
    (selectionChange)="pick($event)"
  />`,
})
class Chips extends Base {}

@Component({
  imports: [PillTabs],
  template: `<app-pill-tabs
    ariaLabel="x"
    [options]="options"
    [value]="value()"
    (selected)="pick($event)"
  />`,
})
class Pills extends Base {}

@Component({
  imports: [SegmentedToggle],
  template: `<app-segmented-toggle
    [options]="options"
    [value]="value()"
    (selectionChange)="pick($event)"
  />`,
})
class Toggle extends Base {}

@Component({
  imports: [SegmentedTabs],
  template: `<app-segmented-tabs
    ariaLabel="x"
    [options]="options"
    [value]="value()"
    (selected)="pick($event)"
  />`,
})
class Tabs extends Base {}

function setup<T extends Base>(component: Type<T>) {
  const fixture: ComponentFixture<T> = TestBed.createComponent(component);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const items = () => Array.from(el.querySelectorAll<HTMLButtonElement>('button'));
  const press = (key: string): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    (document.activeElement ?? items()[0]).dispatchEvent(event);
    fixture.detectChanges();
    return event;
  };
  items()[0].focus();
  fixture.detectChanges();
  return { fixture, host: fixture.componentInstance, items, press };
}

describe.each([
  ['hoje', false],
  ['visual novo', true],
] as const)('teclado dos seletores (%s)', (_, on) => {
  beforeEach(() => {
    if (on) TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
  });

  describe.each([
    ['chips', Chips],
    ['pílulas', Pills],
    ['toggle', Toggle],
  ] as const)('%s', (_name, component) => {
    it('setas, Home e End andam em roda sem escolher; Enter e Espaço escolhem uma vez', () => {
      const { host, items, press } = setup(component);
      const focused = () => items().indexOf(document.activeElement as HTMLButtonElement);
      press('ArrowRight');
      expect(focused()).toBe(1);
      press('End');
      expect(focused()).toBe(2);
      press('ArrowRight');
      expect(focused()).toBe(0);
      press('ArrowLeft');
      expect(focused()).toBe(2);
      press('Home');
      expect(focused()).toBe(0);
      expect(host.spy).not.toHaveBeenCalled();

      press('ArrowDown');
      expect(press('Enter').defaultPrevented).toBe(true);
      press('ArrowDown');
      expect(press(' ').defaultPrevented).toBe(true);
      expect(host.spy.mock.calls).toEqual([['b'], ['c']]);
    });

    it('um só na ordem do Tab: o focado enquanto o foco está dentro, o marcado depois', () => {
      const { fixture, items, press } = setup(component);
      const stops = () => items().map((item) => item.tabIndex);
      press('End');
      expect(stops()).toEqual([-1, -1, 0]);
      items()[2].blur();
      fixture.detectChanges();
      expect(stops()).toEqual([0, -1, -1]);
    });
  });

  it('abas: setas, Home e End trocam a aba e levam o foco', () => {
    const { host, items, press } = setup(Tabs);
    press('ArrowRight');
    press('End');
    press('ArrowRight');
    press('ArrowLeft');
    press('Home');
    expect(host.spy.mock.calls).toEqual([['b'], ['c'], ['a'], ['c'], ['a']]);
    expect(document.activeElement).toBe(items()[0]);
  });
});
