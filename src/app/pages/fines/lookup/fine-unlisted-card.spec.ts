import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { lookupRun, lookupUsage } from './fine-lookup.testing';
import { FineUnlistedCard } from './fine-unlisted-card';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

describe('FineUnlistedCard', () => {
  function render(lastRun: ReturnType<typeof lookupRun> | null, vehicleId: string | null = null) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: FineLookupService,
          useValue: {
            usage: () => of(lookupUsage({ lastRun })),
            vehicle: () => of({ lastRun }),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(FineUnlistedCard);
    fixture.componentRef.setInput('vehicleId', vehicleId);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('mostra uma linha por órgão e manda conferir no Detran', () => {
    const el = render(
      lookupRun({ unlistedFines: [{ agency: 'DER', amountCents: 12000 }, { agency: 'MUNICIPAIS', amountCents: 5000 }] }),
    );
    expect(el.querySelectorAll('[data-unlisted-line]').length).toBe(2);
    expect(el.querySelector('[data-unlisted-advice]')?.textContent).toContain('Confira no site do Detran do estado.');
    expect(el.querySelector('[data-unlisted-failed]')).toBeNull();
  });

  it('o carro lê a busca dele; fonte sem resposta vira nota discreta', () => {
    const el = render(lookupRun({ failedSources: ['X'] }), 'v-1');
    expect(el.querySelector('[data-fine-unlisted]')).toBeNull();
    expect(el.querySelector('[data-unlisted-failed]')?.textContent).toContain('tenta de novo');
  });

  it('sem nada na última busca, o cartão some', () => {
    const el = render(lookupRun());
    expect(el.querySelector('[data-fine-unlisted]')).toBeNull();
    expect(el.querySelector('[data-unlisted-failed]')).toBeNull();
  });
});
