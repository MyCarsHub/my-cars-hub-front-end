import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';

import { VehicleForm } from './vehicle-form';
import { ownerRadio, ownerSelect } from '../../components/vehicle-owner-picker/owner-picker.testing';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const BOTH = { id: 'both', fullName: 'Olívia Exemplo', cpfMasked: '***.***.**X-09', cnpjMasked: '**.***.***/****-81' };
const OTHER = { ...BOTH, id: 'other', fullName: 'Pedro Exemplo' };
const SINGLE = { ...BOTH, id: 'single', fullName: 'Rita Exemplo', cnpjMasked: null };

/** FIX-0984: proprietário com CPF e CNPJ, o carro diz qual dos dois usa. */
describe.each(LOOKS)('VehicleForm: documento deste carro ($look)', ({ next }) => {
  beforeEach(() => TestBed.resetTestingModule());

  function open(stored: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({
      providers: [
        ...lookProviders(next),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ id: 'v1' }), queryParamMap: convertToParamMap({}) },
          },
        },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(VehicleForm);
    const el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    http.expectOne((r) => r.url.endsWith('/vehicles/v1')).flush({
      id: 'v1', plate: 'ABC1D23', type: 'CAR', brand: 'Fiat', model: 'Mobi', hodometer: 1000,
      yearManufacture: 2022, yearModel: 2022, documentOwnerIsCompany: false, ownerId: 'both', ...stored,
    });
    fixture.detectChanges();
    const flushOwners = () => {
      http.expectOne((r) => r.url.endsWith('/owners')).flush([BOTH, OTHER, SINGLE]);
      fixture.detectChanges();
    };
    flushOwners();
    const block = () => el.querySelector('[data-owner-document]');
    const radios = () => Array.from(block()?.querySelectorAll<HTMLElement>('[role="radio"]') ?? []);
    return {
      block,
      picked: () => radios().filter((r) => r.getAttribute('aria-checked') === 'true').map((r) => r.textContent?.trim()),
      choose: (label: string) => {
        radios().find((r) => r.textContent?.trim() === label)?.click();
        fixture.detectChanges();
      },
      owner: (id: string) => {
        ownerSelect(fixture).pick(id);
      },
      save: () => {
        el.querySelector('form')?.dispatchEvent(new Event('submit'));
        fixture.detectChanges();
        return http.expectOne((r) => r.method === 'PUT' && r.url.endsWith('/vehicles/v1'));
      },
      ownerId: () => ownerSelect(fixture).value(),
      backToThirdParty: () => {
        for (const option of ['COMPANY', 'THIRD_PARTY'] as const) {
          ownerRadio(el, option).click();
          fixture.detectChanges();
        }
        flushOwners();
      },
      refresh: () => fixture.detectChanges(),
      summary: () => el.querySelector('[data-form-summary] dl')?.textContent ?? '',
    };
  }

  it('nasce no documento gravado e envia o escolhido, sem reenviar o proprietário', () => {
    const form = open({ ownerDocumentType: 'CNPJ' });
    expect(form.block()?.textContent).toContain('Documento deste carro');
    expect(form.picked()).toEqual(['CNPJ']);
    expect(form.block()?.textContent).toContain('CNPJ **.***.***/****-81');
    form.choose('CPF');
    expect(form.picked()).toEqual(['CPF']);
    const { body } = form.save().request;
    expect(body.ownerDocumentType).toBe('CPF');
    expect('ownerId' in body).toBe(false);
  });

  it('proprietário trocado nasce no CPF; voltar ao gravado devolve o documento dele', () => {
    const form = open({ ownerDocumentType: 'CNPJ' });
    form.owner('other');
    expect(form.picked()).toEqual(['CPF']);
    form.owner('both');
    expect(form.picked()).toEqual(['CNPJ']);
    form.owner('other');
    expect(form.save().request.body).toMatchObject({ ownerId: 'other', ownerDocumentType: 'CPF' });
  });

  it('"Da minha empresa" e de volta: o proprietário e o documento gravados reaparecem', () => {
    const form = open({ ownerDocumentType: 'CNPJ' });
    form.backToThirdParty();
    expect(form.ownerId()).toBe('both');
    expect(form.picked()).toEqual(['CNPJ']);
    const { body } = form.save().request;
    expect('ownerId' in body).toBe(false);
    expect('documentOwnerIsCompany' in body).toBe(false);
  });

  it('com um documento só, nada aparece e nada é enviado', () => {
    const form = open({ ownerDocumentType: 'CNPJ' });
    form.owner('single');
    expect(form.block()).toBeNull();
    const { body } = form.save().request;
    expect(body.ownerId).toBe('single');
    expect('ownerDocumentType' in body).toBe(false);
  });

  it('sem o campo na leitura, nada vem marcado e nada é enviado até a pessoa escolher', () => {
    const form = open();
    expect(form.block()).not.toBeNull();
    expect(form.picked()).toEqual([]);
    expect('ownerDocumentType' in form.save().request.body).toBe(false);
  });

  it('a recusa do servidor aparece na escolha e some ao trocar', () => {
    const form = open({ ownerDocumentType: 'CPF' });
    form.choose('CNPJ');
    const message = 'Este proprietário não tem CNPJ cadastrado.';
    form.save().flush(
      { status: 400, message: 'Dados inválidos', fieldErrors: { ownerDocumentType: message } },
      { status: 400, statusText: 'Bad Request' },
    );
    form.refresh();
    expect(form.block()?.querySelector('[role="alert"]')?.textContent).toContain(message);
    form.choose('CPF');
    expect(form.block()?.querySelector('[role="alert"]')).toBeNull();
  });

  it.runIf(next)('o Resumo diz o nome de quem foi escolhido', () => {
    const form = open({ ownerDocumentType: 'CPF' });
    form.refresh();
    expect(form.summary()).toContain('Olívia Exemplo');
    form.owner('other');
    form.refresh();
    expect(form.summary()).toContain('Pedro Exemplo');
  });
});
