import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { provideUiNextOn } from '../../services/ui-next.testing';
import { ActionsMenu } from '../core/actions-menu/actions-menu';
import { AttachmentTile } from './attachment-tile';

@Component({
  imports: [ActionsMenu, AttachmentTile],
  template: `<app-attachment-tile
    label="Foto" note="JPG" ariaLabel="Trocar foto" [state]="'filled'" [image]="image()" (pressed)="presses = presses + 1">
    <app-actions-menu label="Ações da foto"><button type="button" role="menuitem">Remover</button></app-actions-menu>
  </app-attachment-tile>`,
})
class Host {
  readonly image = signal<string | null>('https://cdn.test/a.jpg');
  presses = 0;
}

describe('AttachmentTile: foto e 3 pontos', () => {
  function open() {
    TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('a foto ocupa a folha; se não abrir, volta a folha desenhada; outra foto tenta de novo', () => {
    const { fixture, el } = open();
    const image = () => el.querySelector('[data-tile-image]');
    expect(image()?.getAttribute('src')).toBe('https://cdn.test/a.jpg');
    image()!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(image()).toBeNull();
    expect(el.querySelector('.sheet')).not.toBeNull();
    fixture.componentInstance.image.set('https://cdn.test/b.jpg');
    fixture.detectChanges();
    expect(image()?.getAttribute('src')).toBe('https://cdn.test/b.jpg');
  });

  it('os 3 pontos ficam fora do botão da folha e abrir o menu não a aciona', () => {
    const { fixture, el } = open();
    const dots = el.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')!;
    expect(dots.parentElement!.closest('button')).toBeNull();
    dots.click();
    fixture.detectChanges();
    expect(dots.getAttribute('aria-expanded')).toBe('true');
    expect(fixture.componentInstance.presses).toBe(0);
  });
});
