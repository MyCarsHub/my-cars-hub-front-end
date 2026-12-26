import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { OwnCarService } from '../../../services/own-car.service';
import type { OwnCar } from '../../../types/own-car.types';
import { OwnCarHomeCard } from './own-car-home-card';
import { OWN_CAR } from './own-car.testing';

describe('own car on the start page', () => {
  function render(answer: Observable<OwnCar | null>): HTMLElement {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: OwnCarService, useValue: { get: () => answer } },
      ],
    });
    const fixture = TestBed.createComponent(OwnCarHomeCard);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('shows his car and opens "Meu carro"', () => {
    const host = render(of(OWN_CAR));
    expect(host.textContent).toContain('Volkswagen Polo');
    expect(host.textContent).toContain('TST-5M55');
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/meu-carro');
  });

  it('without a car, asks for it', () => {
    const host = render(of(null));
    expect(host.textContent).toContain('Cadastre o seu carro');
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/meu-carro/novo');
  });

  it('a failed read never says that there is no car', () => {
    const host = render(throwError(() => new Error('offline')));
    expect(host.textContent?.trim()).toBe('');
  });
});
