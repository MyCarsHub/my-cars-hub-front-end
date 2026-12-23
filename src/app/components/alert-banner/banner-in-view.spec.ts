import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AlertBanner } from './alert-banner';
import { BannerInView } from './banner-in-view';

@Component({
  imports: [AlertBanner, BannerInView],
  template: `
    @if (error(); as message) {
      <app-alert-banner appInView [message]="message" />
    }
    <app-alert-banner [appInView]="lost()" message="Outro" />
  `,
})
class Host {
  readonly error = signal('');
  readonly lost = signal(false);
}

describe('BannerInView', () => {
  const scroll = vi.fn();
  const original = Element.prototype.scrollIntoView;

  beforeEach(() => {
    scroll.mockClear();
    Element.prototype.scrollIntoView = scroll;
  });
  afterEach(() => {
    Element.prototype.scrollIntoView = original;
  });

  it('rola até o aviso quando ele aparece, e só então', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    expect(scroll).not.toHaveBeenCalled();
    fixture.componentInstance.error.set('Falhou');
    await fixture.whenStable();
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it('com condição, espera ela valer', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    fixture.componentInstance.lost.set(true);
    await fixture.whenStable();
    expect(scroll).toHaveBeenCalledTimes(1);
  });
});
