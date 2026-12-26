import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FineDetail } from '../fine-detail';
import { FinesService } from '../../../services/fines.service';
import { FineAppealsService } from '../../../services/fine-appeals.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { DriverService } from '../../../services/driver.service';
import { NotificationService } from '../../../services/notification.service';
import { ApiErrorService } from '../../../services/api-error.service';
import type { Fine } from '../../../types/fine.types';
import type { FineAppeal } from '../../../types/fine-appeal.types';
import { appealRequest } from './fine-appeal-sheet';
import { FINE_APPEAL_IN_PROGRESS } from './fine-appeal-model';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

/**
 * FEAT-0674/0675 — Recorrer de verdade (canvas MultRedRecorrer): a folha registra e edita o
 * recurso, o cartão Recursos mostra o chip do resultado, os anexos e o ⋮ (Editar, Registrar
 * resposta, Excluir com confirmação), e o histórico vem do servidor.
 */
const FINE: Fine = {
  id: 'fine-1',
  createdDate: '2026-12-04T08:00:00',
  modifyDate: null,
  companyId: 'co-1',
  vehicleId: 'veh-1',
  driverId: null,
  infractionCode: '605-01',
  description: 'Avançar sinal vermelho',
  infractionDate: '2026-12-03T18:42:00',
  location: 'Av. Brigadeiro Faria Lima, 2.100',
  amountCents: 29_347,
  points: 7,
  severity: 'GRAVISSIMA',
  dueDate: '2026-12-22',
  status: 'PENDING',
  paidDate: null,
  notes: null,
  paidBy: 'COMPANY',
  issuingAgency: 'DETRAN-SP',
  responsibilityPending: false,
  appeals: [],
  timeline: [],
};

const APPEAL: FineAppeal = {
  id: 'ap-1',
  fineId: 'fine-1',
  instance: 'JARI',
  agency: 'DETRAN-SP',
  protocolNumber: '2026/118734',
  filedDate: '2026-12-15',
  deadline: null,
  result: 'PENDING',
  resultDate: null,
  createdDate: '2026-12-15T10:00:00',
  documents: [],
};

const CONTESTED: Fine = {
  ...FINE,
  status: 'CONTESTED',
  appeals: [APPEAL],
  timeline: [
    { type: 'INFRACTION', date: '2026-12-03', detail: null, appealId: null },
    { type: 'REGISTERED', date: '2026-12-04', detail: 'DIRECTD', appealId: null },
    { type: 'APPEAL_FILED', date: '2026-12-15', detail: 'JARI', appealId: 'ap-1' },
    { type: 'DUE', date: '2026-12-22', detail: null, appealId: null },
  ],
};

interface AppealsMock {
  file: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
  decide: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
  uploadDocument: ReturnType<typeof vi.fn>;
  documentSignedUrl: ReturnType<typeof vi.fn>;
  deleteDocument: ReturnType<typeof vi.fn>;
}

function appealsMock(over: Partial<AppealsMock> = {}): AppealsMock {
  return {
    file: vi.fn(),
    update: vi.fn(),
    decide: vi.fn(),
    remove: vi.fn(),
    uploadDocument: vi.fn(),
    documentSignedUrl: vi.fn(),
    deleteDocument: vi.fn(),
    ...over,
  };
}

async function mount(fine: Fine, appeals: AppealsMock) {
  TestBed.resetTestingModule();
  const notifications = { error: vi.fn(), warning: vi.fn(), info: vi.fn(), success: vi.fn() };
  await TestBed.configureTestingModule({
    imports: [FineDetail],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      ApiErrorService,
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => FINE.id } } } },
      {
        provide: FinesService,
        useValue: { getOne: vi.fn().mockReturnValue(of(fine)), update: vi.fn(), pay: vi.fn(), remove: vi.fn() },
      },
      { provide: FineAppealsService, useValue: appeals },
      {
        provide: VehiclesService,
        useValue: { getOne: vi.fn().mockReturnValue(of({ id: 'veh-1', plate: 'RTA2C81', brand: 'chevrolet', model: 'onix' })) },
      },
      { provide: DriverService, useValue: { getOne: vi.fn() } },
      { provide: NotificationService, useValue: notifications },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(FineDetail);
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  const el = fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(selector: string) => el.querySelector(selector) as T | null;
  const click = async (selector: string) => {
    (el.querySelector(selector) as HTMLElement).click();
    await settle();
  };
  const type = async (selector: string, value: string) => {
    const input = el.querySelector(selector) as HTMLInputElement | HTMLSelectElement;
    input.value = value;
    input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input'));
    await settle();
  };
  /** O ⋮ só põe as ações na página quando abre; o primeiro é o do topo. */
  const openMenu = (index = 0) =>
    (el.querySelectorAll('app-actions-menu button[aria-haspopup="menu"]')[index] as HTMLElement).click();
  const openTopMenu = async () => {
    openMenu(0);
    await settle();
  };
  const openAppealMenu = async () => {
    const triggers = el.querySelectorAll('app-fine-appeals-card app-actions-menu button[aria-haspopup="menu"]');
    (triggers[0] as HTMLElement).click();
    await settle();
  };
  return { fixture, el, q, click, type, settle, openTopMenu, openAppealMenu, notifications };
}

describe('appealRequest', () => {
  it('texto vazio sai como nulo; órgão e protocolo sem espaços nas pontas', () => {
    expect(
      appealRequest({ instance: 'JARI', agency: '  ', protocolNumber: ' 12/3 ', filedDate: '2026-12-15', deadline: '' }),
    ).toEqual({ instance: 'JARI', agency: null, protocolNumber: '12/3', filedDate: '2026-12-15', deadline: null });
  });
});

describe('FineDetail — Recorrer (FEAT-0674/0675)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('topo: o ⋮ continua com Editar, Recorrer, Marcar como paga e Excluir por último', async () => {
    const { el, openTopMenu } = await mount(FINE, appealsMock());
    await openTopMenu();
    const items = Array.from(el.querySelectorAll('app-actions-menu')[0].querySelectorAll('[role="menuitem"]')).map(
      (i) => i.getAttribute('data-menu'),
    );
    expect(items).toEqual(['edit', 'appeal', 'pay', 'delete']);
  });

  it('registrar: manda instância, órgão, data e protocolo, e o histórico mostra a espera pela resposta', async () => {
    const file = vi.fn().mockReturnValue(of(CONTESTED));
    const { el, q, click, type, openTopMenu } = await mount(FINE, appealsMock({ file }));
    await openTopMenu();
    await click('[data-menu="appeal"]');
    expect(q('[role="dialog"]')?.textContent).toContain('Registrar recurso');
    expect(q('[data-fine-subject]')?.textContent).toContain('RTA-2C81');
    expect(q<HTMLInputElement>('#appeal-agency')?.placeholder).toBe('DETRAN-SP');
    await type('#appeal-instance', 'JARI');
    await type('#appeal-agency', 'DETRAN-SP');
    await type('#appeal-filed', '2026-12-15');
    await type('#appeal-protocol', '2026/118734');
    await click('[data-action="confirm-appeal"]');
    expect(file).toHaveBeenCalledWith('fine-1', {
      instance: 'JARI',
      agency: 'DETRAN-SP',
      protocolNumber: '2026/118734',
      filedDate: '2026-12-15',
      deadline: null,
    });
    expect(q('[data-fine-status]')?.textContent).toContain('Recorrida');
    expect(q('[data-step="appeal"]')?.getAttribute('data-state')).toBe('current');
    expect(q('[data-step="appeal-filed-ap-1"]')?.textContent).toContain('protocolo 2026/118734');
    expect(q('[data-step="infraction"]')?.textContent).toContain('03/12');
    expect(q('[data-appeal="ap-1"] [data-appeal-result]')?.textContent).toContain('Aguardando');
    expect(el.querySelectorAll('[data-fine-appeals] [data-appeal]').length).toBe(1);
  });

  it('registrar com anexo: o arquivo sobe depois do recurso existir', async () => {
    const file = vi.fn().mockReturnValue(of(CONTESTED));
    const doc = { id: 'doc-1', appealId: 'ap-1', fileName: 'recurso.pdf', mimeType: 'application/pdf', sizeBytes: 320_000, createdDate: '2026-12-15T10:00:00' };
    const uploadDocument = vi.fn().mockReturnValue(of(doc));
    const { q, click, openTopMenu, fixture } = await mount(FINE, appealsMock({ file, uploadDocument }));
    await openTopMenu();
    await click('[data-menu="appeal"]');
    const pdf = new File(['%PDF-1.7'], 'recurso.pdf', { type: 'application/pdf' });
    const input = q<HTMLInputElement>('[data-appeal-attachment] input[type="file"]')!;
    Object.defineProperty(input, 'files', { value: [pdf], configurable: true });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(q('[data-file-name]')?.textContent).toContain('recurso.pdf');
    await click('[data-action="confirm-appeal"]');
    expect(uploadDocument).toHaveBeenCalledWith('fine-1', 'ap-1', pdf, expect.anything());
    expect(q('[data-appeal="ap-1"] [data-file-row]')?.textContent).toContain('recurso.pdf');
  });

  it('409: a mensagem fica dentro da folha', async () => {
    const file = vi.fn().mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'Já existe um recurso em andamento.' } })),
    );
    const { q, click, openTopMenu } = await mount(FINE, appealsMock({ file }));
    await openTopMenu();
    await click('[data-menu="appeal"]');
    await click('[data-action="confirm-appeal"]');
    expect(q('[role="dialog"]')?.textContent).toContain('Já existe um recurso em andamento.');
  });

  it('409 sem mensagem do servidor: a folha mostra o texto padrão de recurso em andamento', async () => {
    const file = vi.fn().mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: null })));
    const { q, click, openTopMenu } = await mount(FINE, appealsMock({ file }));
    await openTopMenu();
    await click('[data-menu="appeal"]');
    await click('[data-action="confirm-appeal"]');
    expect(q('[role="dialog"]')?.textContent).toContain(FINE_APPEAL_IN_PROGRESS);
  });

  it('com recurso aguardando, o ⋮ do topo não oferece Recorrer de novo', async () => {
    const { el, openTopMenu } = await mount(CONTESTED, appealsMock());
    await openTopMenu();
    expect(el.querySelector('[data-menu="appeal"]')).toBeNull();
  });

  it('editar: a mesma folha, preenchida, grava com PUT', async () => {
    const update = vi.fn().mockReturnValue(of(CONTESTED));
    const { q, click, type, openAppealMenu } = await mount(CONTESTED, appealsMock({ update }));
    await openAppealMenu();
    await click('[data-appeal-menu="edit"]');
    expect(q('[role="dialog"]')?.textContent).toContain('Editar recurso');
    expect(q<HTMLInputElement>('#appeal-protocol')?.value).toBe('2026/118734');
    expect(q('[data-appeal-attachment]')).toBeNull();
    await type('#appeal-deadline', '2026-12-30');
    await click('[data-action="confirm-appeal"]');
    expect(update).toHaveBeenCalledWith('fine-1', 'ap-1', expect.objectContaining({ deadline: '2026-12-30', instance: 'JARI' }));
  });

  it('registrar resposta: Deferido com a data; a multa volta cancelada e o chip vira Deferido', async () => {
    const accepted: Fine = {
      ...CONTESTED,
      status: 'CANCELED',
      appeals: [{ ...APPEAL, result: 'ACCEPTED', resultDate: '2026-12-17' }],
      timeline: [...CONTESTED.timeline!.filter((e) => e.type !== 'DUE'), { type: 'APPEAL_ACCEPTED', date: '2026-12-17', detail: 'JARI', appealId: 'ap-1' }],
    };
    const decide = vi.fn().mockReturnValue(of(accepted));
    const { q, click, type, openAppealMenu } = await mount(CONTESTED, appealsMock({ decide }));
    await openAppealMenu();
    await click('[data-appeal-menu="result"]');
    expect(q<HTMLButtonElement>('[data-action="confirm-result"]')?.disabled).toBe(true);
    await click('[data-result="ACCEPTED"]');
    await type('#appeal-result-date', '2026-12-17');
    await click('[data-action="confirm-result"]');
    expect(decide).toHaveBeenCalledWith('fine-1', 'ap-1', { result: 'ACCEPTED', resultDate: '2026-12-17' });
    expect(q('[data-appeal="ap-1"] [data-appeal-result]')?.textContent).toContain('Deferido');
    expect(q('[data-step="appeal-answer-ap-1"]')?.textContent).toContain('17/12');
    expect(q('[data-appeal-menu="result"]')).toBeNull();
  });

  it('deferido com cobrança aberta: avisa para cancelar em Ajustes, com o link', async () => {
    const fine: Fine = {
      ...CONTESTED,
      status: 'CANCELED',
      appeals: [{ ...APPEAL, result: 'ACCEPTED', resultDate: '2026-12-17' }],
      driverChargeAttention: { chargeId: 'adj-9', status: 'PENDING' },
    };
    const { q } = await mount(fine, appealsMock());
    expect(q('[data-charge-notice]')?.textContent).toContain('A cobrança ao motorista continua aberta; cancele em Ajustes.');
    expect(q('[data-link="attention-charge"]')?.getAttribute('href')).toBe('/ajustes/adj-9');
  });

  it('deferido com cobrança paga: avisa para avaliar o estorno', async () => {
    const fine: Fine = {
      ...CONTESTED,
      status: 'CANCELED',
      appeals: [{ ...APPEAL, result: 'ACCEPTED', resultDate: '2026-12-17' }],
      driverChargeAttention: { chargeId: 'adj-9', status: 'PAID' },
    };
    const { q } = await mount(fine, appealsMock());
    expect(q('[data-charge-notice]')?.textContent).toContain('O motorista já pagou esta multa; avalie o estorno em Ajustes.');
  });

  it('excluir: pede confirmação antes; cancelar não chama o servidor, confirmar chama', async () => {
    const remove = vi.fn().mockReturnValue(of({ ...FINE, appeals: [] }));
    const { el, q, click, settle, openAppealMenu } = await mount(CONTESTED, appealsMock({ remove }));
    await openAppealMenu();
    await click('[data-appeal-menu="delete"]');
    const dialog = () => Array.from(el.querySelectorAll('[role="alertdialog"], [role="dialog"]')).find((d) => d.textContent?.includes('Excluir recurso'));
    expect(dialog()).toBeTruthy();
    const buttons = () => Array.from(dialog()!.querySelectorAll('button')) as HTMLButtonElement[];
    buttons().find((b) => b.textContent?.includes('Cancelar'))!.click();
    expect(remove).not.toHaveBeenCalled();
    await openAppealMenu();
    await click('[data-appeal-menu="delete"]');
    buttons().find((b) => b.textContent?.trim() === 'Excluir')!.click();
    expect(remove).toHaveBeenCalledWith('fine-1', 'ap-1');
    await settle();
    expect(q('[data-fine-appeals]')).toBeNull();
  });
});
