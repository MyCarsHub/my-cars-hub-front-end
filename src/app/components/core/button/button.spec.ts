import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, RouterLink } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Icon } from '../icon/icon';
import { componentCss } from '../component-css.testing';
import { Button, ButtonKind, ButtonPhase } from './button';

@Component({
  imports: [Button, Icon, RouterLink],
  template: `
    <form (submit)="submitted(); $event.preventDefault()">
      <button
        type="submit"
        [appButton]="kind()"
        [phase]="phase()"
        [full]="full()"
        [small]="small()"
        [disabled]="disabled()"
        (click)="clicked()"
      >
        <app-icon name="check" /> Salvar
      </button>
    </form>
    <a appButton routerLink="/destino" [phase]="phase()" [disabled]="disabled()">Abrir</a>
  `,
})
class Host {
  readonly kind = signal<ButtonKind | ''>('');
  readonly phase = signal<ButtonPhase>('idle');
  readonly full = signal(false);
  readonly small = signal(false);
  readonly disabled = signal(false);
  readonly clicked = vi.fn();
  readonly submitted = vi.fn();
}

describe('Button', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  function render(set: (host: Host) => void = () => undefined) {
    const fixture = TestBed.createComponent(Host);
    set(fixture.componentInstance);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const goes = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    return {
      goes,
      fixture,
      host: fixture.componentInstance,
      button: root.querySelector('button') as HTMLButtonElement,
      link: root.querySelector('a') as HTMLAnchorElement,
    };
  }

  /** O anel e o certo são os desenhos que não vêm de quem usa. */
  const mark = (el: HTMLElement) => el.querySelector(':scope > svg');

  it('is the orange action when no kind is given', () => {
    const { button } = render();
    expect(button.classList).toContain('bg-primary-500');
    expect(button.classList).toContain('min-h-action');
    expect(button.classList).toContain('rounded-button');
  });

  it.each<[ButtonKind, string]>([
    ['primary', 'bg-primary-500'],
    ['positive', 'bg-emerald-700'],
    ['neutral', 'bg-surface-strong'],
    ['danger', 'bg-rose-600'],
    ['black', 'bg-black'],
    ['contrast', 'bg-fg'],
    ['outline', 'ring-edge-field'],
  ])('%s is painted %s', (kind, background) => {
    const { classList } = render((h) => h.kind.set(kind)).button;
    expect(classList).toContain(background);
    expect(classList.contains('bg-primary-500')).toBe(kind === 'primary');
  });

  it.each<ButtonKind>(['primary', 'positive', 'neutral', 'danger', 'black', 'contrast', 'outline'])(
    '%s: no click, submit or link goes through while it is busy, done or disabled',
    (kind) => {
      const { fixture, button, link, host, goes } = render((h) => h.kind.set(kind));
      const press = () => {
        fixture.detectChanges();
        button.click();
        link.click();
      };
      for (const phase of ['busy', 'done'] as const) {
        host.phase.set(phase);
        press();
      }
      host.phase.set('idle');
      host.disabled.set(true);
      press();
      expect(host.clicked).not.toHaveBeenCalled();
      expect(host.submitted).not.toHaveBeenCalled();
      expect(goes).not.toHaveBeenCalled();

      host.disabled.set(false);
      press();
      expect(host.clicked).toHaveBeenCalledTimes(1);
      expect(goes).toHaveBeenCalledTimes(1);
    },
  );

  it('small: 44px high beside the text of its row, and the usual height without it', () => {
    const { classList } = render((h) => h.small.set(true)).button;
    expect(classList).toContain('min-h-11');
    expect(classList).not.toContain('min-h-action');
    expect(render().button.classList).not.toContain('min-h-11');
  });

  it('idle: clicks, submits and says nothing about being busy', () => {
    const { button, link, host, goes } = render();
    button.click();
    link.click();
    expect(goes).toHaveBeenCalledTimes(1);
    expect(host.clicked).toHaveBeenCalledTimes(1);
    expect(host.submitted).toHaveBeenCalledTimes(1);
    expect(button.hasAttribute('aria-busy')).toBe(false);
    expect(button.hasAttribute('aria-disabled')).toBe(false);
    expect(mark(button)).toBeNull();
  });

  it('busy: a ring over the label, which stays there to hold the width and the name', () => {
    const { button } = render((h) => h.phase.set('busy'));
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(mark(button)?.querySelector('circle')).not.toBeNull();
    expect(button.textContent?.trim()).toBe('Salvar');
    expect(button.querySelector('span')?.classList).toContain('opacity-0');
    expect(button.querySelector('app-icon')).not.toBeNull();
  });

  it('busy: neither the click nor the form nor the link goes through, and focus stays', () => {
    const { button, link, host, goes } = render((h) => h.phase.set('busy'));
    button.click();
    link.click();
    expect(host.clicked).not.toHaveBeenCalled();
    expect(host.submitted).not.toHaveBeenCalled();
    expect(goes).not.toHaveBeenCalled();
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('true');
  });

  it('a middle click opens the link in a tab only when it is idle', () => {
    const { fixture, link, host } = render();
    const middleClickGoes = () =>
      link.dispatchEvent(
        new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true }),
      );
    expect(middleClickGoes()).toBe(true);

    host.phase.set('busy');
    fixture.detectChanges();
    expect(middleClickGoes()).toBe(false);

    host.phase.set('idle');
    host.disabled.set(true);
    fixture.detectChanges();
    expect(middleClickGoes()).toBe(false);
  });

  it('goes back to work when it is no longer busy', () => {
    const { fixture, button, host } = render((h) => h.phase.set('busy'));
    host.phase.set('idle');
    fixture.detectChanges();
    button.click();
    expect(host.clicked).toHaveBeenCalledTimes(1);
    expect(mark(button)).toBeNull();
  });

  it('done: a check on green whatever the kind, and no second click', () => {
    const { button, host } = render((h) => {
      h.kind.set('primary');
      h.phase.set('done');
    });
    expect(mark(button)?.querySelector('path')).not.toBeNull();
    expect(mark(button)?.querySelector('circle')).toBeNull();
    expect(button.classList).toContain('bg-emerald-700');
    expect(button.classList).not.toContain('bg-primary-500');
    expect(button.hasAttribute('aria-busy')).toBe(false);
    button.click();
    expect(host.clicked).not.toHaveBeenCalled();
  });

  describe('the circle (boards Luxo)', () => {
    afterEach(() => document.documentElement.classList.remove('ui-next'));

    it.each(['busy', 'done'] as const)('new look, %s: the button shrinks to a circle', (phase) => {
      document.documentElement.classList.add('ui-next');
      const { fixture, button, host } = render((h) => h.full.set(true));
      const rest = componentCss(button);
      expect(rest).toContain('--cut: inset(-1rem); clip-path: var(--cut)');
      host.phase.set(phase);
      fixture.detectChanges();
      expect(button.hasAttribute('data-circle')).toBe(true);
      expect(componentCss(button)).toMatch(/--cut: inset\(calc\(50% - /);
      expect(button.classList).toContain('w-full');
      host.phase.set('idle');
      fixture.detectChanges();
      expect(componentCss(button)).toBe(rest);
    });

    it("today's look: nothing is cut", () => {
      const { button } = render((h) => h.phase.set('busy'));
      expect(componentCss(button)).not.toContain('clip-path');
    });

    it('the outline kind gets a fill, or the circle would be two loose dashes', () => {
      const { button } = render((h) => {
        h.kind.set('outline');
        h.phase.set('busy');
      });
      expect(button.classList).toContain('next:ring-0');
      expect(button.classList).toContain('next:bg-fg/[0.12]');
    });
  });

  it('disabled: the real attribute on a button, aria on a link, and neither acts', () => {
    const { button, link, host, goes } = render((h) => h.disabled.set(true));
    expect(button.disabled).toBe(true);
    expect(link.hasAttribute('disabled')).toBe(false);
    expect(link.getAttribute('aria-disabled')).toBe('true');
    button.click();
    link.click();
    expect(host.clicked).not.toHaveBeenCalled();
    expect(goes).not.toHaveBeenCalled();
  });

  it('takes the whole line only when asked', () => {
    expect(render().button.classList).not.toContain('w-full');
    expect(render((h) => h.full.set(true)).button.classList).toContain('w-full');
  });
});
