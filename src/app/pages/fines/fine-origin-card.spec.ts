import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { FineOriginCard, FineOriginInput } from './fine-origin-card';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

/** O cartão Origem nunca apresenta o código do órgão como se fosse o nome (prod 15/12). */
describe('FineOriginCard — órgão', () => {
  function render(issuingAgency: string | null) {
    const fixture = TestBed.createComponent(FineOriginCard);
    const fine: FineOriginInput = { source: 'DIRECTD', issuingAgency, createdDate: '2026-12-15T08:00:00' };
    fixture.componentRef.setInput('fine', fine);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
      label: el.querySelector('[data-fine-agency-label]')?.textContent?.trim(),
      value: el.querySelector('[data-fine-agency]')?.textContent?.trim(),
    };
  }

  it('só o código: rótulo "Órgão (código)"', () => {
    expect(render('126200')).toEqual({ label: 'Órgão (código)', value: '126200' });
  });

  it('com o nome: rótulo "Órgão"', () => {
    expect(render('DETRAN-SP')).toEqual({ label: 'Órgão', value: 'DETRAN-SP' });
  });

  it('sem órgão: travessão', () => {
    expect(render(null)).toEqual({ label: 'Órgão', value: '—' });
  });
});
