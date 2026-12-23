import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnersService } from '../../services/owners.service';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { OwnerForm } from './owner-form';

describe.each(LOOKS)('OwnerForm ($look)', ({ next }) => {
  let create: ReturnType<typeof vi.fn>;

  function setup() {
    TestBed.resetTestingModule();
    create = vi.fn().mockReturnValue(of({ id: 'o1' }));
    TestBed.configureTestingModule({
      imports: [OwnerForm],
      providers: [
        ...lookProviders(next),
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
    (el.querySelector('[data-owner-save], [data-form-save]') as HTMLButtonElement).click();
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
    (el.querySelector('input[data-owner-consent], [data-owner-consent] input') as HTMLInputElement).click();
    (el.querySelector('[data-owner-save], [data-form-save]') as HTMLButtonElement).click();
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

  function fill(el: HTMLElement): void {
    type(el, '[data-owner-name]', 'Antônio Ribeiro');
    type(el, '[data-owner-cpf]', '529.982.247-25');
    type(el, '[data-owner-phone]', '(11) 98412-3377');
    type(el, '[data-owner-pix]', 'antonio@exemplo.com');
    (el.querySelector('input[data-owner-consent], [data-owner-consent] input') as HTMLInputElement).click();
  }

  it('valor fixo quinzenal envia FIXED_PER_CAR_PER_PERIOD, BIWEEKLY e a administradora', () => {
    const { fixture, el } = setup();
    fill(el);
    (el.querySelector(next ? '[data-testid=fee-FIXED] input' : '[data-fee-fixed]') as HTMLElement).click();
    fixture.detectChanges();
    const radios = Array.from(el.querySelectorAll('[data-owner-frequency] button'));
    (radios[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Por carro, por quinzena');
    type(el, '[data-owner-fee]', '150,00');
    type(el, '[data-owner-administrator]', 'Lima Frotas');
    (el.querySelector('[data-owner-save], [data-form-save]') as HTMLButtonElement).click();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        feeType: 'FIXED_PER_CAR_PER_PERIOD',
        feeValue: 15000,
        payoutFrequency: 'BIWEEKLY',
        administratorName: 'Lima Frotas',
      }),
    );
  });

  it('padrão: mensal, porcentagem e sem administradora', () => {
    const { fixture, el } = setup();
    fill(el);
    type(el, '[data-owner-fee]', '10');
    (el.querySelector('[data-owner-save], [data-form-save]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        feeType: 'PERCENT',
        feeValue: 1000,
        payoutFrequency: 'MONTHLY',
        administratorName: null,
      }),
    );
  });

  it('proprietário legado FIXED_PER_CAR_PER_MONTH abre como valor fixo e salva como PERIOD', () => {
    TestBed.resetTestingModule();
    const update = vi.fn().mockReturnValue(of({ id: 'o1' }));
    const owner = {
      id: 'o1', fullName: 'Legado', phone: '11984123377', email: null, pixKeyMasked: '*******0001',
      cpfMasked: '***.***.**X-56', cnpjMasked: null, feeType: 'FIXED_PER_CAR_PER_MONTH', feeValue: 35000,
      payoutFrequency: null, administratorName: null, consentAt: '2026-03-02T10:00:00',
    };
    TestBed.configureTestingModule({
      imports: [OwnerForm],
      providers: [
        ...lookProviders(next),
        provideRouter([]),
        provideNoopAnimations(),
        ApiErrorService,
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'o1' }) } } },
        { provide: OwnersService, useValue: { create: vi.fn(), update, get: vi.fn().mockReturnValue(of({ owner, vehicles: [] })) } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(OwnerForm);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect((el.querySelector('[data-owner-fee]') as HTMLInputElement).value).toBe('350,00');
    if (next) {
      expect(el.querySelector<HTMLInputElement>('[data-testid=fee-FIXED] input')?.checked).toBe(true);
    } else {
      expect(el.querySelector('[data-fee-fixed]')?.getAttribute('aria-checked')).toBe('true');
    }
    (el.querySelector('[data-owner-save], [data-form-save]') as HTMLButtonElement).click();
    expect(update).toHaveBeenCalledWith(
      'o1',
      expect.objectContaining({ feeType: 'FIXED_PER_CAR_PER_PERIOD', feeValue: 35000, payoutFrequency: 'MONTHLY' }),
    );
  });
});
