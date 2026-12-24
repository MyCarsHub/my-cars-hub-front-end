import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { lookProviders } from '../../../services/ui-next.testing';
import { PaintedSheet } from './painted-sheet';

@Component({
  imports: [PaintedSheet],
  template: `
    <app-painted-sheet
      title="Mudar de plano"
      label="MyCarsHub"
      [figure]="figure()"
      [amountCents]="cents()"
      sub="25 veículos"
      [blocks]="{ on: on(), total: 25 }"
      [busy]="busy()"
      (closed)="closed()"
    >
      <p paintedLead id="lead">15 carros hoje</p>
      <button type="button" id="own">Mudar</button>
    </app-painted-sheet>
  `,
})
class Page {
  readonly figure = signal('Pro');
  readonly cents = signal<number | null>(null);
  readonly on = signal(15);
  readonly busy = signal(false);
  readonly closed = vi.fn();
}

function open() {
  TestBed.configureTestingModule({ providers: [...lookProviders(true)] });
  const fixture = TestBed.createComponent(Page);
  fixture.detectChanges();
  const find = (sel: string) => document.querySelector<HTMLElement>(sel);
  return { fixture, page: fixture.componentInstance, find };
}

afterEach(() => TestBed.resetTestingModule());

describe('PaintedSheet', () => {
  it('a name or money in the big number, the content of whoever uses it, and one block per unit', () => {
    const { fixture, page, find } = open();
    expect(find('[role="dialog"]')).not.toBeNull();
    expect(find('[data-painted-figure]')!.textContent!.trim()).toBe('Pro');
    expect(find('#lead')).not.toBeNull();
    expect(find('#own')).not.toBeNull();
    expect(find('app-lit-car')).not.toBeNull();
    expect(find('app-unit-blocks')!.querySelectorAll('i, span')).toHaveLength(25);
    page.cents.set(536);
    fixture.detectChanges();
    expect(find('[data-painted-art]')!.textContent).toMatch(/R\$\s*5,36/);
  });

  it('busy locks the X; free, it closes', async () => {
    const { fixture, page, find } = open();
    page.busy.set(true);
    fixture.detectChanges();
    find('[data-painted-close]')!.click();
    await fixture.whenStable();
    expect(page.closed).not.toHaveBeenCalled();
    page.busy.set(false);
    fixture.detectChanges();
    find('[data-painted-close]')!.click();
    await vi.waitFor(() => expect(page.closed).toHaveBeenCalledTimes(1), 2000);
  });
});
