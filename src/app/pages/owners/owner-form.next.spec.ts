import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { DockStore } from '../../components/core/dock/dock.store';
import { OwnersService } from '../../services/owners.service';
import { provideUiNextOn } from '../../services/ui-next.testing';
import { OwnerForm } from './owner-form';

describe('OwnerForm no visual novo', () => {
  it('a taxa ganha o próprio cartão, uma vez só, e a barra salva', () => {
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}) } } },
        { provide: OwnersService, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(OwnerForm);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('[data-owner-fee]')).toHaveLength(1);
    const card = el.querySelector('[data-owner-fee]')!.closest('app-page-card')!;
    expect(card.textContent).toContain('Sua taxa de administração');
    expect(card.querySelector('[data-owner-pix]')).toBeNull();
    const offer = TestBed.inject(DockStore).offer();
    expect(offer?.label()).toBe('Salvar');
    offer!.run();
    fixture.detectChanges();
    expect(el.textContent).toContain('Informe o nome completo ou a razão social.');
  });
});
