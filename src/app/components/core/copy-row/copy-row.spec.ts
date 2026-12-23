import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CopyRow } from './copy-row';

describe('CopyRow', () => {
  afterEach(() => vi.unstubAllGlobals());

  function setup(inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(CopyRow);
    for (const [k, v] of Object.entries({ key: 'amount', label: 'Valor', value: 'R$ 680,00', copy: '680,00', ...inputs }))
      fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, button: () => el.querySelector<HTMLButtonElement>('button') };
  }

  it('copia o texto do site, não o que está escrito, e diz que copiou', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { fixture, el, button } = setup();
    expect(button()?.getAttribute('aria-label')).toBe('Copiar Valor');
    button()?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(writeText).toHaveBeenCalledWith('680,00');
    expect(el.querySelector('[aria-live]')?.textContent).toBe('Copiado.');
  });

  it('sem permissão de copiar, avisa quem usa e não finge', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('no')) } });
    const { fixture, el, button } = setup();
    const failed = vi.fn();
    fixture.componentInstance.failed.subscribe(failed);
    button()?.click();
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
    expect(failed).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[aria-live]')?.textContent).toBe('');
  });

  it('dado que falta não tem botão', () => {
    expect(setup({ copy: null, missing: true }).button()).toBeNull();
  });
});
