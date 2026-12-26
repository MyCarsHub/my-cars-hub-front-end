import { TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { stubMedia } from '../../components/core/bottom-sheet/sheet.testing';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { InsuranceFirstDue } from './insurance-first-due';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

describe.each(LOOKS)('InsuranceFirstDue ($look)', ({ next }) => {
  afterEach(() => vi.unstubAllGlobals());

  it('mesmo rótulo e mesma dica, e a data digitada fica no controle', () => {
    stubMedia('64rem');
    TestBed.configureTestingModule({ providers: [...lookProviders(next)] });
    const fixture = TestBed.createComponent(InsuranceFirstDue);
    const control = new FormControl('', { nonNullable: true });
    fixture.componentRef.setInput('control', control);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector<HTMLInputElement>('#insurance-installments-first-due')!;
    const hint = el.querySelector(`#${input.getAttribute('aria-describedby')}`);

    expect(!!input.closest('app-date-field')).toBe(next);
    expect(el.querySelector(`label[for="${input.id}"]`)!.textContent).toContain('Vencimento da 1ª parcela');
    expect(hint!.textContent).toContain('Em branco, o sistema decide a partir da vigência.');
    input.value = '2026-10-05';
    input.dispatchEvent(new Event('input'));
    expect(control.value).toBe('2026-10-05');
  });
});
