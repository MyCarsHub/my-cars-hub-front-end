import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationService } from '../../services/notification.service';
import { OwnersService } from '../../services/owners.service';
import { provideUiNextOn } from '../../services/ui-next.testing';
import type { Owner } from '../../types/owner.types';
import { OwnerRemoveStored, OwnerStoredField } from './owner-remove-stored';

const OWNER: Owner = {
  id: 'o1',
  createdDate: null,
  fullName: 'Olívia Exemplo',
  cpfMasked: '***.000.000-**',
  cnpjMasked: null,
  phone: '11900000000',
  email: 'olivia@exemplo.test',
  pixKeyMasked: 'ol***@exemplo.test',
  feeType: 'FIXED_PER_CAR_PER_MONTH',
  feeValue: 15000,
  payoutFrequency: 'WEEKLY',
  administratorName: 'Lima Frotas',
  consentAt: null,
  vehicleCount: 1,
  complete: true,
};

describe('OwnerRemoveStored', () => {
  const update = vi.fn();
  const get = vi.fn();
  const notes = { success: vi.fn(), error: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    get.mockReturnValue(of({ owner: OWNER, vehicles: [] }));
    update.mockImplementation(() => of({ ...OWNER, address: null }));
  });

  function setup(field: OwnerStoredField) {
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        provideNoopAnimations(),
        { provide: OwnersService, useValue: { get, update } },
        { provide: NotificationService, useValue: notes },
      ],
    });
    const fixture = TestBed.createComponent(OwnerRemoveStored);
    fixture.componentRef.setInput('owner', OWNER);
    fixture.componentRef.setInput('field', field);
    const removed = vi.fn();
    fixture.componentInstance.removed.subscribe(removed);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-owner-remove]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const confirm = () => {
      const buttons = [...document.querySelectorAll<HTMLButtonElement>('app-confirm-dialog button')];
      buttons.find((b) => b.textContent?.trim() === 'Remover')!.click();
      fixture.detectChanges();
    };
    return { confirm, removed };
  }

  it('nada é gravado antes da confirmação', () => {
    setup('address');
    expect(document.body.textContent).toContain('O endereço de Olívia Exemplo sai do cadastro.');
    expect(update).not.toHaveBeenCalled();
  });

  it('endereço: vai todo em branco (null manteria), e o resto volta como estava', () => {
    const { confirm, removed } = setup('address');
    confirm();
    expect(update).toHaveBeenCalledWith('o1', {
      fullName: 'Olívia Exemplo',
      cpf: null,
      cnpj: null,
      phone: '11900000000',
      email: 'olivia@exemplo.test',
      pixKey: null,
      feeType: 'FIXED_PER_CAR_PER_MONTH',
      feeValue: 15000,
      payoutFrequency: 'WEEKLY',
      consent: false,
      address: { cep: '', street: '', number: '', complement: '', district: '', city: '', uf: '' },
      administratorName: 'Lima Frotas',
    });
    expect(removed).toHaveBeenCalledOnce();
    expect(notes.success).toHaveBeenCalledWith('Endereço removido.');
  });

  it('administradora: vai null e o endereço gravado fica', () => {
    setup('administrator').confirm();
    expect(update.mock.calls[0][1]).toMatchObject({ administratorName: null, address: null });
  });

  it('cadastro incompleto: diz o que falta e não grava', () => {
    get.mockReturnValue(of({ owner: { ...OWNER, phone: null }, vehicles: [] }));
    const { confirm, removed } = setup('address');
    confirm();
    expect(update).not.toHaveBeenCalled();
    expect(removed).not.toHaveBeenCalled();
    expect(notes.error.mock.calls[0][0]).toContain('Complete o telefone');
  });

  it('erro ao gravar: avisa e não diz que removeu', () => {
    update.mockReturnValue(throwError(() => new Error('x')));
    const { confirm, removed } = setup('address');
    confirm();
    expect(removed).not.toHaveBeenCalled();
    expect(notes.error).toHaveBeenCalledWith('Não foi possível remover o endereço.');
  });
});
