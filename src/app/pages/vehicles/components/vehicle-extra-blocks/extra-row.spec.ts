import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { renderNext } from '../../../../services/ui-next.testing';
import { ExtraRow } from './extra-row';

const BASE = { icon: 'shield', title: 'Seguro', detail: 'Seguradora, apólice e vigência', label: 'Adicionar seguro' };

describe('ExtraRow', () => {
  it('o que não existe é um botão que abre, com o nome inteiro para o leitor de tela', () => {
    const fixture = renderNext(ExtraRow, { ...BASE, controls: 'x' }, [provideRouter([])]);
    const button = (fixture.nativeElement as HTMLElement).querySelector('button')!;
    let toggles = 0;
    fixture.componentInstance.toggled.subscribe(() => toggles++);
    expect(button.getAttribute('aria-label')).toContain('Adicionar seguro');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    button.click();
    expect(toggles).toBe(1);
    fixture.componentRef.setInput('disabled', true);
    fixture.componentRef.setInput('reason', 'Veículo vendido');
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
    expect(button.title).toBe('Veículo vendido');
  });

  it('o que já existe é um link para a tela dele', () => {
    const fixture = renderNext(ExtraRow, { ...BASE, link: '/seguros' }, [provideRouter([])]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/seguros');
    expect(el.querySelector('button')).toBeNull();
    TestBed.resetTestingModule();
  });
});
