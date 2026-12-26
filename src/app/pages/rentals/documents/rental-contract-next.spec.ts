import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { UiNext } from '../../../services/ui-next.service';
import { RentalDocumentDto, SignatureStatus } from '../../../types/rental.types';
import { RentalContractNext } from './rental-contract-next';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

const file = (generated = false) =>
  ({
    id: 'doc-1',
    generated,
    sizeBytes: 1_258_291,
    createdDate: '2026-12-02T12:00:00Z',
  }) as unknown as RentalDocumentDto;

describe('RentalContractNext', () => {
  let fixture: ComponentFixture<RentalContractNext>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [RentalContractNext],
      providers: [provideNoopAnimations(), { provide: UiNext, useValue: { on: signal(true) } }],
    });
    fixture = TestBed.createComponent(RentalContractNext);
  });

  const host = () => fixture.nativeElement as HTMLElement;
  const block = () => host().querySelector('[data-testid="contract-block"]');
  const button = (label: string) =>
    [...host().querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(label));

  function show(inputs: Record<string, unknown>): void {
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  }

  it.each<[SignatureStatus, boolean, string]>([
    ['PENDING', false, 'Falta a assinatura'],
    ['SIGNED', false, 'Tudo assinado'],
    ['NOT_REQUIRED', true, 'Contrato pronto'],
  ])('%s: the painted block says where the contract stands', (status, generated, title) => {
    show({ contract: file(generated), status });
    expect(block()?.textContent).toContain(title);
  });

  it.each<[SignatureStatus]>([['NOT_REQUIRED'], ['REFUSED'], ['EXPIRED']])(
    '%s of an uploaded file has no painted block',
    (status) => {
      show({ contract: file(), status });
      expect(block()).toBeNull();
    },
  );

  it('the file row carries type, size and date separated by commas', () => {
    show({ contract: file(), status: 'NOT_REQUIRED' });
    const row = host().querySelector('[data-testid="contract-file-row"]');
    expect(row?.textContent).toMatch(/PDF, 1,2 MB, enviado em 02\/12\/2026/);
    expect(row?.textContent).not.toContain('·');
  });

  it('who only sees rentals reads that there is no contract, with nothing to press', () => {
    show({ contract: null, canReplace: false });
    expect(host().textContent).toContain('Nenhum contrato enviado ainda.');
    expect(host().querySelectorAll('button')).toHaveLength(0);
  });

  it('no contract: only the upload is offered, and it asks for the file', () => {
    const pick = vi.fn();
    fixture.componentInstance.pick.subscribe(pick);
    show({ contract: null, canReplace: true });
    expect(host().querySelector('[data-testid="contract-file-row"]')).toBeNull();
    button('Enviar contrato')?.click();
    expect(pick).toHaveBeenCalledTimes(1);
  });

  it('refused: explains, and asks for the signature again', () => {
    const request = vi.fn();
    fixture.componentInstance.request.subscribe(request);
    show({ contract: file(), status: 'REFUSED', canRequest: true });
    expect(host().textContent).toContain('O contrato recusado pode ser trocado.');
    button('Reenviar para assinatura')?.click();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('signed: downloads, and does not ask for a signature', () => {
    const download = vi.fn();
    fixture.componentInstance.download.subscribe(download);
    show({ contract: file(), status: 'SIGNED' });
    expect(button('Solicitar assinatura')).toBeUndefined();
    button('Baixar contrato')?.click();
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('uploading: the upload can be cancelled and nothing else is offered', () => {
    const cancel = vi.fn();
    fixture.componentInstance.cancelUpload.subscribe(cancel);
    show({ contract: null, uploading: true });
    expect(button('Enviar contrato')).toBeUndefined();
    button('Cancelar')?.click();
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
