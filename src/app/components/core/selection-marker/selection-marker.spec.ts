import { Component, Type, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { provideUiNextOn } from '../../../services/ui-next.testing';
import { FilterChipGroup } from '../../filter-chip-group/filter-chip-group';
import { SegmentedToggle } from '../../segmented-toggle/segmented-toggle';
import { PillTabs } from '../pill-tabs/pill-tabs';
import { SegmentedTabs } from '../segmented-tabs/segmented-tabs';
import { CHOICE_GROUP, SelectionMarker } from './selection-marker';

/** O jsdom não tem layout: cada opção mede 100x44, com 4px entre elas, e a fileira mostra 250. */
const boxes: Record<string, (el: HTMLElement) => number> = {
  offsetWidth: () => 100,
  offsetHeight: () => 44,
  offsetTop: () => 0,
  offsetLeft: (el) => 104 * Number(el.dataset['at'] ?? 0),
  clientWidth: () => 250,
};

@Component({
  imports: [SelectionMarker],
  template: `
    <div data-row role="radiogroup">
      <span [appSelectionMarker]="value()" [among]="options()"></span>
      @for (option of options(); track option; let i = $index) {
        <button
          type="button"
          role="radio"
          [attr.data-at]="i"
          [attr.aria-checked]="option === value()"
        >
          {{ option }}
        </button>
      }
    </div>
  `,
})
class Host {
  readonly options = signal(['a', 'b', 'c', 'd', 'e']);
  readonly value = signal('a');
}

describe('SelectionMarker', () => {
  let frames: FrameRequestCallback[];
  const own = new Map<string, PropertyDescriptor | undefined>();

  beforeEach(() => {
    frames = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => frames.push(cb));
    for (const [name, read] of Object.entries(boxes)) {
      own.set(name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name));
      Object.defineProperty(HTMLElement.prototype, name, {
        configurable: true,
        get(this: HTMLElement) {
          return read(this);
        },
      });
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const [name, descriptor] of own) {
      if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor);
      else Reflect.deleteProperty(HTMLElement.prototype, name);
    }
  });

  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    TestBed.tick();
    const row = fixture.nativeElement.querySelector('[data-row]') as HTMLElement;
    const marker = row.querySelector('[data-thumb]') as HTMLElement;
    const choose = (value: string) => {
      fixture.componentInstance.value.set(value);
      fixture.detectChanges();
      TestBed.tick();
    };
    return { fixture, row, marker, choose };
  }

  it('nasce no lugar da escolhida, sem deslizar, e só depois do primeiro quadro passa a deslizar', () => {
    const { fixture, marker, choose } = render();
    expect(marker.style.transform).toBe('translate3d(0px,0px,0)');
    expect(marker.style.width).toBe('100px');
    expect(marker.getAttribute('aria-hidden')).toBe('true');
    expect(marker.className).not.toContain('transition');

    frames.splice(0).forEach((cb) => cb(0));
    fixture.detectChanges();
    expect(marker.className).toContain('ease-ios');
    expect(marker.className).toContain('motion-reduce:transition-none');

    choose('b');
    expect(marker.style.transform).toBe('translate3d(104px,0px,0)');
  });

  it('é branco no escuro e preto no claro, nunca laranja', () => {
    const { marker } = render();
    expect(marker.classList).toContain('bg-black');
    expect(marker.classList).toContain('dark:bg-white');
    expect(marker.className).not.toContain('primary');
  });

  it('some quando nenhuma opção está marcada', () => {
    const { marker, choose } = render();
    expect(marker.classList).not.toContain('opacity-0');
    choose('fora da lista');
    expect(marker.classList).toContain('opacity-0');
  });

  it('rola só a fileira até a escolhida, com um pedaço da vizinha à vista', () => {
    const { row, choose } = render();
    expect(row.scrollLeft).toBe(0);
    // Sem `scrollTo` no jsdom a rolagem é direta: fim da terceira (308) + 48 - 250 à vista.
    Object.defineProperty(row, 'scrollTo', { value: undefined });
    choose('c');
    expect(row.scrollLeft).toBe(106);
    choose('a');
    expect(row.scrollLeft).toBe(0);
  });

  /**
   * Safari do iPhone: numa fileira com `mask-image`, o marcador em 3D era pintado por cima do texto
   * escolhido. O que resolve é o par: o grupo isolado e o marcador no fundo dele.
   */
  it('fica no fundo de um grupo isolado, atrás do texto', () => {
    const { marker } = render();
    expect(marker.className.split(' ')).toContain('-z-1');
    expect(CHOICE_GROUP.split(' ')).toEqual(['relative', 'isolate']);
  });

  it.each([
    [FilterChipGroup, { scrollable: true }],
    [FilterChipGroup, { scrollable: false }],
    [PillTabs, {}],
    [SegmentedToggle, {}],
    [SegmentedTabs, {}],
  ])('%o isola o grupo do marcador', (component: Type<unknown>, inputs) => {
    TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
    const fixture = TestBed.createComponent(component);
    const options = [
      { value: 'a', label: 'A' },
      { value: 'b', label: 'B' },
    ];
    for (const [name, value] of Object.entries({
      options,
      value: 'a',
      ariaLabel: 'Situação',
      ...inputs,
    })) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    const group = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-thumb]',
    )!.parentElement!;
    expect(group.classList).toContain('isolate');
  });
});
