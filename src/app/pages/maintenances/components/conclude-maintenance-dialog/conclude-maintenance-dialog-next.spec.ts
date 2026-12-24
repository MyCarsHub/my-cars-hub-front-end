import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture } from '@angular/core/testing';

import { stubMedia } from '../../../../components/core/bottom-sheet/sheet.testing';
import { renderNext } from '../../../../services/ui-next.testing';
import { ConcludeMaintenanceDialog } from './conclude-maintenance-dialog';

describe('ConcludeMaintenanceDialog no visual novo', () => {
  let fixture: ComponentFixture<ConcludeMaintenanceDialog>;
  const root = (): HTMLElement => fixture.nativeElement;
  const main = (): HTMLButtonElement =>
    [...root().querySelectorAll('button')].find((b) => b.textContent?.includes('Concluir'))!;
  const escape = (): boolean =>
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));

  beforeEach(() => {
    stubMedia('reduce');
    fixture = renderNext(ConcludeMaintenanceDialog, { open: true, defaultValue: 51000 });
    fixture.detectChanges();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('abre no motor da folha com o foco no hodômetro e confirma a leitura', () => {
    const confirmed = vi.fn();
    fixture.componentInstance.confirmed.subscribe(confirmed);
    expect(root().querySelector('app-bottom-sheet h2')!.textContent).toBe('Concluir manutenção');
    expect(document.activeElement?.id).toBe('conclude-maint-hodometer');
    main().click();
    expect(confirmed).toHaveBeenCalledWith(51000);
  });

  it('mostra o hodômetro com ponto e km, e lê o que mostra', () => {
    const confirmed = vi.fn();
    fixture.componentInstance.confirmed.subscribe(confirmed);
    const field = root().querySelector<HTMLInputElement>('#conclude-maint-hodometer')!;
    expect(field.value).toBe('51.000');
    expect(root().querySelector('app-field-box')!.textContent).toContain('km');
    field.value = '52.300';
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    main().click();
    expect(confirmed).toHaveBeenCalledWith(52300);
  });

  it('o Esc fecha uma vez; com a ação em voo, não fecha', () => {
    const cancelled = vi.fn();
    fixture.componentInstance.cancelled.subscribe(cancelled);
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    escape();
    expect(cancelled).not.toHaveBeenCalled();
    expect(main().getAttribute('aria-busy')).toBe('true');

    fixture.componentRef.setInput('busy', false);
    fixture.detectChanges();
    escape();
    expect(cancelled).toHaveBeenCalledTimes(1);
  });
});
