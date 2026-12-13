import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnersService } from '../../services/owners.service';
import { OwnerForm } from './owner-form';

describe('OwnerForm', () => {
  let create: ReturnType<typeof vi.fn>;

  function setup() {
    TestBed.resetTestingModule();
    create = vi.fn().mockReturnValue(of({ id: 'o1' }));
    TestBed.configureTestingModule({
      imports: [OwnerForm],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ApiErrorService,
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}) } } },
        { provide: OwnersService, useValue: { create, update: vi.fn(), get: vi.fn() } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(OwnerForm);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  function type(el: HTMLElement, selector: string, value: string): void {
    const input = el.querySelector(selector) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  beforeEach(() => TestBed.resetTestingModule());

  it('campos com 16px (iOS não dá zoom)', () => {
    const { el } = setup();
    el.querySelectorAll('input[type=text], input[type=email], input[type=tel]').forEach((i) =>
      expect(i.className).toContain('text-base'),
    );
  });

  it('sem o aceite LGPD não salva', () => {
    const { fixture, el } = setup();
    type(el, '[data-owner-name]', 'Antônio Ribeiro');
    type(el, '[data-owner-cpf]', '529.982.247-25');
    type(el, '[data-owner-phone]', '(11) 98412-3377');
    type(el, '[data-owner-pix]', 'antonio@exemplo.com');
    type(el, '[data-owner-fee]', '15');
    (el.querySelector('[data-owner-save]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(create).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Declare que tem autorização');
  });

  it('envia a taxa em centésimos de ponto e o aceite', () => {
    const { fixture, el } = setup();
    type(el, '[data-owner-name]', 'Antônio Ribeiro');
    type(el, '[data-owner-cpf]', '529.982.247-25');
    type(el, '[data-owner-phone]', '(11) 98412-3377');
    type(el, '[data-owner-pix]', 'antonio@exemplo.com');
    type(el, '[data-owner-fee]', '12,5');
    (el.querySelector('[data-owner-consent]') as HTMLInputElement).click();
    (el.querySelector('[data-owner-save]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        fullName: 'Antônio Ribeiro',
        cpf: '52998224725',
        pixKey: 'antonio@exemplo.com',
        feeType: 'PERCENT',
        feeValue: 1250,
        consent: true,
      }),
    );
  });
});
