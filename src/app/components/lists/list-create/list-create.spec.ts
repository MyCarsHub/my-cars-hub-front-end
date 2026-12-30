import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DockStore } from '../../core/dock/dock.store';
import { Icon } from '../../core/icon/icon';
import type { IconName } from '../../core/icon/icon-set';
import { ListCreate } from './list-create';

@Component({
  imports: [ListCreate],
  template: `<app-list-create [link]="link()" label="Nova vistoria" [tone]="tone()" [text]="text()" [icon]="icon()" (pressed)="pressed()" />`,
})
class Page {
  readonly link = signal<string | null>(null);
  readonly tone = signal<'primary' | 'neutral'>('primary');
  readonly text = signal<string | null>(null);
  readonly icon = signal<IconName>('plus');
  readonly pressed = vi.fn();
}

function open(link: string | null) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Page);
  fixture.componentInstance.link.set(link);
  fixture.detectChanges();
  const host = fixture.nativeElement.querySelector('app-list-create') as HTMLElement;
  return { fixture, host, page: fixture.componentInstance, dock: TestBed.inject(DockStore) };
}

afterEach(() => TestBed.resetTestingModule());

describe('ListCreate', () => {
  it('without a link it is a button that asks the page', () => {
    const { host, page } = open(null);
    expect(host.querySelector('a')).toBeNull();
    const button = host.querySelector('button')!;
    expect(button.textContent!.trim()).toBe('Nova');
    expect(button.getAttribute('aria-label')).toBe('Nova vistoria');
    button.click();
    expect(page.pressed).toHaveBeenCalledTimes(1);
  });

  it('without a link the bottom bar gets the action, and this one steps aside only for the bar', () => {
    const { fixture, host, page, dock } = open(null);
    expect(host.classList).not.toContain('hidden');
    dock.visible.set(true);
    dock.head.set('place');
    fixture.detectChanges();
    expect(host.classList).toContain('hidden');
    expect(dock.offer()!.label()).toBe('Nova vistoria');
    dock.offer()!.run();
    expect(page.pressed).toHaveBeenCalledTimes(1);
  });

  it('with a link the bar finds it by itself, except inside the page of one vehicle', () => {
    const { fixture, host, dock } = open('/multas/novo');
    expect(host.querySelector('a')!.getAttribute('href')).toBe('/multas/novo');
    dock.visible.set(true);
    dock.head.set('place');
    fixture.detectChanges();
    expect(dock.offer()).toBeNull();
    dock.head.set('detail');
    fixture.detectChanges();
    expect(dock.offer()!.label()).toBe('Nova vistoria');
    expect(host.classList).toContain('hidden');
  });

  it('neutral: its own words, no orange, and the round button of the bar follows', () => {
    const { fixture, host, page, dock } = open('/multas/novo');
    expect(host.querySelector('a')!.className).toContain('bg-primary');
    page.tone.set('neutral');
    page.text.set('Cadastrar à mão');
    fixture.detectChanges();
    const link = host.querySelector('a')!;
    expect(link.className).not.toContain('bg-primary');
    expect(link.textContent!.trim()).toBe('Cadastrar à mão');
    expect(link.hasAttribute('aria-label')).toBe(false);
    dock.visible.set(true);
    dock.head.set('place');
    fixture.detectChanges();
    expect(dock.offer()!.neutral!()).toBe(true);
    page.tone.set('primary');
    fixture.detectChanges();
    expect(dock.offer()).toBeNull();
  });

  it('a drawing of its own stays on the page: the round button of the bar is always the plus', () => {
    const { fixture, page, dock } = open(null);
    const drawn = () => (fixture.debugElement.query(By.directive(Icon)).componentInstance as Icon).name();
    expect(drawn()).toBe('plus');
    page.icon.set('user-plus');
    fixture.detectChanges();
    expect(drawn()).toBe('user-plus');
    expect(dock.offer()!.icon!()).toBe('plus');
  });
});
