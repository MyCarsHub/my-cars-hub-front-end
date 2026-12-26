import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnersService } from '../../services/owners.service';
import { Owner } from '../../types/owner.types';
import { OwnerDocumentType } from '../../types/vehicle.types';
import { VehicleOwnerPicker } from './vehicle-owner-picker';
import { ownerSelect } from './owner-picker.testing';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { STAFF_SETS, everyTestAsOwner, signInStaff } from '../../services/staff-access.testing';

everyTestAsOwner();

function owner(id: string, name: string, cpf: string | null, cnpj: string | null = null): Owner {
  return {
    id, createdDate: null, fullName: name, cpfMasked: cpf, cnpjMasked: cnpj, phone: null, email: null,
    pixKeyMasked: null, feeType: null, feeValue: null, payoutFrequency: null, administratorName: null, consentAt: null, vehicleCount: 0, complete: false,
  };
}

@Component({
  imports: [VehicleOwnerPicker],
  template: `<app-vehicle-owner-picker [control]="control" [documentType]="documentType" [legacyMasked]="legacy()"
    [storedOwnerId]="stored()" />`,
})
class Host {
  readonly control = new FormControl('', { nonNullable: true });
  readonly legacy = signal<string | null>(null);
  readonly documentType = new FormControl<OwnerDocumentType | ''>('', { nonNullable: true });
  readonly stored = signal('');
}

/** Como no cadastro do carro: o seletor mora dentro do `<form>` que salva o veículo. */
@Component({
  imports: [ReactiveFormsModule, VehicleOwnerPicker],
  template: `<form [formGroup]="form">
    @if (open()) {
      <app-vehicle-owner-picker [control]="form.controls.ownerId" [documentType]="documentType" />
    }
  </form>`,
})
class FormHost {
  readonly form = new FormGroup({ ownerId: new FormControl('', { nonNullable: true }) });
  readonly documentType = new FormControl<OwnerDocumentType | ''>('', { nonNullable: true });
  readonly open = signal(true);
}

describe.each(LOOKS)('VehicleOwnerPicker ($look)', ({ next }) => {
  let quickCreate: ReturnType<typeof vi.fn>;

  function setup(legacy: string | null = null) {
    TestBed.resetTestingModule();
    quickCreate = vi.fn().mockReturnValue(of(owner('o3', 'Nova Dona', '***.***.**X-25')));
    TestBed.configureTestingModule({
      imports: [Host, FormHost],
      providers: [
        ...lookProviders(next),
        ApiErrorService,
        {
          provide: OwnersService,
          useValue: {
            list: () => of([owner('o1', 'Antônio Ribeiro', '***.***.**X-56'), owner('o2', 'Frota Sul Ltda', null, '**.***.***/****-81')]),
            quickCreate,
          },
        },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.legacy.set(legacy);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement, host: fixture.componentInstance };
  }
  const q = <T extends Element>(el: HTMLElement, s: string) => el.querySelector(s) as T;
  function type(el: HTMLElement, selector: string, value: string): void {
    const input = q<HTMLInputElement>(el, selector);
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  /** A caixa do aceite: o próprio campo hoje, dentro do `app-check-row` no visual novo. */
  const consent = (el: HTMLElement) =>
    q<HTMLElement>(el, 'input[data-quick-consent], [data-quick-consent] [role="checkbox"], [data-quick-consent] input');

  beforeEach(() => TestBed.resetTestingModule());

  it('lista os proprietários como "Nome · documento mascarado" e grava o id escolhido', () => {
    const { fixture, el, host } = setup();
    const select = ownerSelect(fixture);
    const joiner = next ? ' ' : ' · ';
    expect(select.labels()).toContain(`Antônio Ribeiro${joiner}CPF ***.***.**X-56`);
    expect(select.labels()).toContain(`Frota Sul Ltda${joiner}CNPJ **.***.***/****-81`);
    // O `app-search-select` já tem 16px na folha dele.
    if (!next) expect(q(el, '[data-owner-select]').className).toContain('text-base');
    select.pick('o1');
    expect(host.control.value).toBe('o1');
    expect(el.textContent).toContain('O CPF ou CNPJ vem do cadastro do proprietário');
  });

  it(`com CPF e CNPJ, o seletor mostra ${next ? 'o nome e os dois documentos' : 'só o nome'}`, () => {
    setup();
    vi.spyOn(TestBed.inject(OwnersService), 'list').mockReturnValue(of([owner('o4', 'Olívia Exemplo', '***.***.**X-09', '**.***.***/****-81')]));
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    expect(ownerSelect(fixture).labels()).toContain(
      next ? 'Olívia Exemplo CPF ***.***.**X-09, CNPJ **.***.***/****-81' : 'Olívia Exemplo',
    );
  });

  it('lista que não carregou: diz o motivo sob o seletor e tenta de novo', () => {
    setup();
    const list = vi.spyOn(TestBed.inject(OwnersService), 'list').mockReturnValue(throwError(() => new Error('boom')));
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBeTruthy();
    list.mockReturnValue(of([owner('o1', 'Antônio Ribeiro', '***.***.**X-56')]));
    q<HTMLButtonElement>(el, '[data-owner-list-retry]').click();
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(ownerSelect(fixture).labels().join()).toContain('Antônio Ribeiro');
  });

  it('quem não vê os repasses cadastra um proprietário novo, e a lista nem é pedida', () => {
    signInStaff({ ...STAFF_SETS['Sem nada'], VEHICLES: 'MANAGE' });
    setup();
    const list = vi.spyOn(TestBed.inject(OwnersService), 'list');
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(list).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"], [data-owner-list-retry]')).toBeNull();
    expect(el.querySelector('[data-owner-new], [data-quick-name]')).not.toBeNull();
  });

  it('carro com documento avulso antigo: avisa que continua valendo até escolher alguém', () => {
    const { el } = setup('***.***.**X-25');
    expect(el.textContent).toContain('***.***.**X-25');
  });

  it('"Cadastrar novo proprietário" exige o aceite, cria e já escolhe', () => {
    const { fixture, el, host } = setup();
    q<HTMLButtonElement>(el, '[data-owner-new]').click();
    fixture.detectChanges();
    type(el, '[data-quick-name]', 'Nova Dona');
    type(el, '[data-quick-document]', '529.982.247-25');
    q<HTMLButtonElement>(el, '[data-quick-save]').click();
    fixture.detectChanges();
    expect(quickCreate).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Declare que tem autorização');

    consent(el).click();
    q<HTMLButtonElement>(el, '[data-quick-save]').click();
    fixture.detectChanges();
    expect(quickCreate).toHaveBeenCalledWith({ fullName: 'Nova Dona', document: '52998224725', consent: true });
    expect(host.control.value).toBe('o3');
    expect(el.querySelector('[data-quick-name]')).toBeNull();
  });

  describe('proprietário digitado e ainda não cadastrado (FIX-0981)', () => {
    function openDraft() {
      setup();
      const fixture = TestBed.createComponent(FormHost);
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      q<HTMLButtonElement>(el, '[data-owner-new]').click();
      fixture.detectChanges();
      return { fixture, el, form: fixture.componentInstance.form };
    }

    it('segura o salvar do carro e diz o que falta, em vez de perder o que foi digitado', () => {
      const { fixture, el, form } = openDraft();
      expect(form.valid).toBe(true);
      type(el, '[data-quick-name]', 'Nova Dona');
      expect(form.valid).toBe(false);
      q<HTMLFormElement>(el, 'form').dispatchEvent(new Event('submit'));
      fixture.detectChanges();
      expect(q(el, '[data-owner-quick] [role=alert]').textContent).toContain('Cadastrar e escolher');
    });

    it('cadastrar, cancelar ou voltar para "a locadora" libera o carro', () => {
      const saved = openDraft();
      type(saved.el, '[data-quick-name]', 'Nova Dona');
      type(saved.el, '[data-quick-document]', '529.982.247-25');
      consent(saved.el).click();
      q<HTMLButtonElement>(saved.el, '[data-quick-save]').click();
      expect(saved.form.valid).toBe(true);
      expect(saved.form.value.ownerId).toBe('o3');

      const cancelled = openDraft();
      type(cancelled.el, '[data-quick-name]', 'Nova Dona');
      q<HTMLButtonElement>(cancelled.el, '[data-quick-cancel]').click();
      expect(cancelled.form.valid).toBe(true);

      const closed = openDraft();
      type(closed.el, '[data-quick-name]', 'Nova Dona');
      closed.fixture.componentInstance.open.set(false);
      closed.fixture.detectChanges();
      expect(closed.form.valid).toBe(true);
    });

    it('o motivo aparece no campo do nome e some quando o que foi digitado é apagado (FIX-0983)', () => {
      const { fixture, el } = openDraft();
      const name = q<HTMLInputElement>(el, '[data-quick-name]');
      const submit = () => {
        q<HTMLFormElement>(el, 'form').dispatchEvent(new Event('submit'));
        fixture.detectChanges();
      };
      type(el, '[data-quick-name]', 'Nova Dona');
      submit();
      expect(name.getAttribute('aria-invalid')).toBe('true');
      expect(q(el, `#${name.getAttribute('aria-describedby')}`).textContent).toContain('ainda não foi cadastrado');
      type(el, '[data-quick-name]', '');
      fixture.detectChanges();
      expect(el.querySelector('[data-owner-quick] [role=alert]')).toBeNull();
      expect(name.getAttribute('aria-invalid')).toBeNull();
    });

    it('traz o bloco para a tela só quando o foco foi para o nome', async () => {
      const { fixture, el } = openDraft();
      document.body.append(fixture.nativeElement);
      const scroll = vi.fn();
      q<HTMLElement>(el, '[data-owner-quick]').scrollIntoView = scroll;
      type(el, '[data-quick-name]', 'Nova Dona');
      const submit = async () => {
        q<HTMLFormElement>(el, 'form').dispatchEvent(new Event('submit'));
        fixture.detectChanges();
        await fixture.whenStable();
      };
      await submit();
      expect(scroll).not.toHaveBeenCalled();
      q<HTMLInputElement>(el, '[data-quick-name]').focus();
      await submit();
      expect(scroll).toHaveBeenCalledWith({ block: 'center' });
    });

    it('sem proprietário escolhido, diz como o carro fica salvo', () => {
      const { fixture, el } = openDraft();
      const note = () => el.querySelector('[data-owner-none]')?.textContent ?? null;
      expect(note()).toContain('sem proprietário cadastrado');
      type(el, '[data-quick-name]', 'Nova Dona');
      fixture.detectChanges();
      expect(note()).toBeNull();
      q<HTMLButtonElement>(el, '[data-quick-cancel]').click();
      fixture.detectChanges();
      expect(note()).toContain('sem proprietário cadastrado');
      fixture.componentInstance.form.controls.ownerId.setValue('o1');
      fixture.componentRef.changeDetectorRef.markForCheck();
      q<HTMLSelectElement>(el, '[data-owner-select]').dispatchEvent(new Event('change'));
      fixture.detectChanges();
      expect(note()).toBeNull();
    });

    it('com documento antigo ou proprietário já gravado, não diz que fica sem proprietário', () => {
      expect(setup('***.***.**X-25').el.querySelector('[data-owner-none]')).toBeNull();
      const { fixture, el } = setup();
      expect(el.querySelector('[data-owner-none]')).not.toBeNull();
      fixture.componentInstance.stored.set('o1');
      fixture.detectChanges();
      expect(el.querySelector('[data-owner-none]')).toBeNull();
    });

    it('Enter no cadastro rápido cadastra o proprietário, não salva o carro', () => {
      const { el } = openDraft();
      type(el, '[data-quick-name]', 'Nova Dona');
      type(el, '[data-quick-document]', '529.982.247-25');
      consent(el).click();
      const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      q(el, '[data-quick-document]').dispatchEvent(enter);
      expect(enter.defaultPrevented).toBe(true);
      expect(quickCreate).toHaveBeenCalledTimes(1);
    });
  });
});
