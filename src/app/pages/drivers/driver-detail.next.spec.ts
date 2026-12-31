import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, ParamMap, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, NEVER, Observable, Subject, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { AdjustmentsService } from '../../services/adjustments.service';
import { ApiErrorService } from '../../services/api-error.service';
import { staffNoAccess } from '../../services/api-error.testing';
import { DriverDebtService } from '../../services/driver-debt.service';
import { DriverService } from '../../services/driver.service';
import type { DriverDebtDto } from '../../types/charge-resolution.types';
import { OWNED_HTTP_ERRORS } from '../../services/http-errors.context';
import { FinesService } from '../../services/fines.service';
import { InspectionsService } from '../../services/inspections.service';
import { provideUiNextOn } from '../../services/ui-next.testing';
import type { DriverResponse } from '../../types/driver.types';
import type { RentalListItemDto, RentalResponseDto } from '../../types/rental.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { addDaysIso } from '../../utils/adjustments-view';
import { RentalService } from '../rentals/rental.service';
import { DriverDetail } from './driver-detail';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const today = todayInBusinessTz();
const httpError = (status: number) => throwError(() => new HttpErrorResponse({ status }));

function driver(over: Partial<DriverResponse> = {}): DriverResponse {
  return {
    id: 'drv-1',
    createdDate: '2026-01-10T12:00:00',
    modifyDate: null,
    companyId: 'company-internal-id',
    userId: null,
    name: 'JOÃO DA SILVA',
    rg: '123456789',
    document: { type: 'CPF', value: '***.***.**X-25' },
    address: { street: 'Rua A', number: '10', complement: null, district: 'Centro', cep: '01001000', city: 'São Paulo', uf: 'SP' },
    contact: { email: 'joao@empresa.com', phone: '11987654321' },
    licenseNumber: 'ABC12345678',
    licenseCategory: 'B',
    licenseExpiry: addDaysIso(today, 900),
    status: 'AVAILABLE',
    isAppDriver: false,
    thirdPartyContacts: [],
    ...over,
  };
}

function rental(over: Partial<RentalListItemDto> = {}): RentalListItemDto {
  return {
    id: 'ren-1', vehicleId: 'veh-1', driverId: 'drv-1', status: 'ACTIVE', billingFrequency: 'WEEKLY',
    startDate: addDaysIso(today, -30), endDate: addDaysIso(today, 60), totalAmount: 900_00,
    vehiclePlate: 'ABC1D23', vehicleBrand: 'Fiat', vehicleModel: 'Argo', driverName: 'João',
    ...over,
  } as unknown as RentalListItemDto;
}

function charges(...rows: { status: string; in: number; kind?: string }[]): RentalResponseDto {
  return {
    id: 'ren-1', billingFrequency: 'WEEKLY', periodRate: 650_00,
    charges: rows.map((r, i) => ({
      id: `c${i}`, kind: r.kind ?? 'RENTAL_PERIOD', amount: 650_00, status: r.status, periodIndex: i, dueDate: addDaysIso(today, r.in),
    })),
  } as unknown as RentalResponseDto;
}

interface World {
  driver?: (id: string) => Observable<DriverResponse>;
  rentals?: (q: { driverId: string }) => Observable<{ content: RentalListItemDto[]; total?: number }>;
  detail?: (id?: string, context?: HttpContext) => Observable<RentalResponseDto>;
  fines?: (filters: unknown, context?: HttpContext) => Observable<unknown>;
  adjustments?: (query: unknown, context?: HttpContext) => Observable<unknown>;
  debt?: () => Observable<DriverDebtDto | null>;
  inspections?: (filters: unknown, context?: HttpContext) => Observable<unknown>;
}

describe('Detalhe do motorista, visual novo', () => {
  let fixture: ComponentFixture<DriverDetail>;
  const host = () => fixture.nativeElement as HTMLElement;
  const text = (sel?: string) => ((sel ? host().querySelector(sel) : host())?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const click = async (sel: string) => {
    host().querySelector<HTMLElement>(sel)!.click();
    await settle();
  };

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function open(world: World = {}) {
    const params = new BehaviorSubject<ParamMap>(convertToParamMap({ id: 'drv-1' }));
    const service = {
      getOne: vi.fn(world.driver ?? (() => of(driver()))),
      listDocuments: vi.fn(() => of([])),
      changeStatus: vi.fn((): Observable<DriverResponse> => NEVER),
      remove: vi.fn(() => NEVER),
    };
    const list = vi.fn(world.rentals ?? (() => of({ content: [] })));
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        provideRouter([{ path: '**', children: [] }]),
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: params, get snapshot() { return { paramMap: params.value }; } },
        },
        { provide: DriverService, useValue: service },
        { provide: RentalService, useValue: { list, getById: vi.fn(world.detail ?? (() => of(charges()))) } },
        { provide: FinesService, useValue: { query: world.fines ?? (() => of({ content: [], total: 0 })) } },
        { provide: AdjustmentsService, useValue: { list: world.adjustments ?? (() => of({ page: { content: [], total: 0 } })) } },
        { provide: DriverDebtService, useValue: { ofDriver: world.debt ?? (() => of(null)) } },
        { provide: InspectionsService, useValue: { peek: world.inspections ?? (() => of({ content: [], total: 0 })) } },
        { provide: ApiErrorService, useValue: { claim: vi.fn(), messageFor: (_: unknown, fallback: string) => fallback } },
      ],
    });
    fixture = TestBed.createComponent(DriverDetail);
    await settle();
    return { service, list, go: async (id: string) => { params.next(convertToParamMap({ id })); await settle(); } };
  }

  describe('a dívida de cobranças', () => {
    const debt = (over: Partial<DriverDebtDto> = {}): DriverDebtDto => ({
      driverId: 'drv-1', totalCents: 1_000_00, overdueCents: 300_00, overdueCount: 1, lossCents: 700_00, lossCount: 1,
      charges: [
        { chargeId: 'c8', rentalId: 'ren-1', kind: 'RENTAL_PERIOD', periodIndex: 7, billingFrequency: 'WEEKLY', status: 'LOSS', amountCents: 700_00, dueDate: '2026-11-23', plate: 'ABC1D23', brand: 'Fiat', model: 'Argo' },
        { chargeId: 'c9', rentalId: 'ren-1', kind: 'RENTAL_PERIOD', periodIndex: 8, billingFrequency: 'WEEKLY', status: 'PAST_DUE', amountCents: 300_00, dueDate: '2026-11-30', plate: 'ABC1D23', brand: 'Fiat', model: 'Argo' },
      ],
      ...over,
    });
    const ended = () => of({ content: [rental({ status: 'COMPLETED' })] });

    it('diz quanto, de quê, e abre cada parcela no aluguel dela', async () => {
      await open({ rentals: ended, debt: () => of(debt()) });
      expect(text('[data-history=debt]')).toContain('Dívida em aberto1 perda e 1 atrasada');
      expect(text('[data-history=debt]')).toContain('R$ 1.000,00');
      expect(text('[data-driver-hero]')).toContain('Deve R$ 1.000,00 do último aluguel.');
      await click('[data-history=debt]');
      const lines = [...document.querySelectorAll<HTMLAnchorElement>('[data-debt-line]')];
      expect(lines.map((l) => l.textContent!.replace(/\s+/g, ' '))).toEqual([
        expect.stringMatching(/Semana 8.*R\$.700,00 Perda/),
        expect.stringMatching(/Semana 9.*R\$.300,00 Atrasada/),
      ]);
      expect(lines[0].getAttribute('href')).toBe('/alugueis/ren-1');
    });

    it('de mais de um aluguel, não diz que é do último', async () => {
      const two = debt();
      await open({ rentals: ended, debt: () => of({ ...two, charges: [two.charges[0], { ...two.charges[1], rentalId: 'old' }] }) });
      expect(text('[data-driver-hero]')).toContain('Deve R$ 1.000,00.');
    });

    it.each([
      ['servidor anterior', () => of(null)],
      ['sem dívida', () => of(debt({ totalCents: 0, charges: [] }))],
    ])('%s: a página fica como era', async (_, read) => {
      await open({ rentals: ended, debt: read });
      expect(host().querySelector('[data-history=debt]')).toBeNull();
      expect(text('[data-driver-hero]')).not.toContain('Deve');
    });

    it('a leitura falhou: a linha diz e tenta de novo', async () => {
      const read = vi.fn((): Observable<DriverDebtDto | null> => httpError(500));
      await open({ rentals: ended, debt: read });
      expect(text('[data-history=debt]')).toContain('Não foi possível carregar.');
      await click('[data-history=debt]');
      expect(read).toHaveBeenCalledTimes(2);
    });
  });

  describe('o cartão do topo', () => {
    const hero = () => text('[data-driver-hero]');

    it('aluguel em dia: verde, com placa, valor da semana e a próxima cobrança', async () => {
      await open({ rentals: () => of({ content: [rental()] }), detail: () => of(charges({ status: 'PAID', in: -7 }, { status: 'PENDING', in: 5 })) });
      expect(hero()).toContain('Aluguel em curso');
      expect(hero()).toContain('ABC-1D23, Fiat Argo');
      expect(hero()).toContain('R$ 650,00 por semana. Cobranças em dia. Próxima em');
    });

    it('cobrança atrasada aparece no cartão', async () => {
      await open({ rentals: () => of({ content: [rental()] }), detail: () => of(charges({ status: 'PAST_DUE', in: -2 })) });
      expect(hero()).toContain('Cobrança atrasada desde');
      expect(hero()).not.toContain('em dia');
    });

    it('as cobranças não abriram: diz isso, e nunca "em dia"', async () => {
      await open({ rentals: () => of({ content: [rental()] }), detail: () => httpError(500) });
      expect(hero()).toContain('Não foi possível ler as cobranças agora.');
      expect(hero()).not.toContain('em dia');
    });

    it('sem acesso a Cobranças (o servidor não manda valor nem cobranças): cartão neutro, sem dinheiro inventado', async () => {
      const seen = { id: 'ren-1', billingFrequency: 'WEEKLY' } as unknown as RentalResponseDto;
      await open({ rentals: () => of({ content: [rental({ totalAmount: undefined })] }), detail: () => of(seen) });
      expect(host().querySelector('[data-driver-hero]')!.getAttribute('data-tone')).toBe('dark');
      expect(hero()).toContain('ABC-1D23, Fiat Argo');
      expect(host().querySelector('[data-hero-line]')).toBeNull();
      expect(host().querySelector('[data-history="payments"]')).toBeNull();
      expect(text()).not.toMatch(/NaN|por semana|Nenhuma cobrança/);
      // Preto no cartão escuro sumiria.
      expect(host().querySelector('[data-hero-action]')!.classList).not.toContain('bg-black');
    });

    it('reservado diz quando começa', async () => {
      await open({ rentals: () => of({ content: [rental({ status: 'RESERVED', startDate: '2027-01-04' })] }) });
      expect(hero()).toContain('Aluguel reservado');
      expect(hero()).toContain('Começa em 04/01/2027.');
      expect(text('[data-hero-action]')).toBe('Ver reserva');
    });

    it.each([
      ['pronto', {}, 'Pronto para alugar', 'Criar aluguel'],
      ['suspenso', { status: 'SUSPENDED' as const }, 'Não pode alugar', 'Reativar'],
      ['sem CNH nem endereço', { licenseNumber: null, licenseExpiry: null, address: null }, 'Habilitação e endereço.', 'Completar cadastro'],
      ['CNH vencida', { licenseExpiry: addDaysIso(today, -1) }, 'CNH vencida.', 'Completar cadastro'],
      ['sem RG', { rg: null }, 'Falta para alugarRG.', 'Completar cadastro'],
      ['sem a categoria da CNH', { licenseCategory: null }, 'Falta para alugarHabilitação.', 'Completar cadastro'],
      ['sem documento', { document: { type: 'CPF', value: '' } }, 'Falta para alugarNúmero do documento.', 'Completar cadastro'],
      ['endereço pela metade', { address: { ...driver().address, city: '' } }, 'Falta para alugarEndereço.', 'Completar cadastro'],
    ])('sem aluguel, %s: diz o que falta e leva até lá', async (_, over, says, action) => {
      await open({ driver: () => of(driver(over as Partial<DriverResponse>)) });
      expect(hero()).toContain(says);
      expect(text('[data-hero-action]')).toBe(action);
    });

    it('"Reativar" pede confirmação antes de mudar', async () => {
      const { service } = await open({ driver: () => of(driver({ status: 'SUSPENDED' })) });
      await click('[data-hero-action]');
      expect(text()).toContain('Reativar motorista');
      expect(service.changeStatus).not.toHaveBeenCalled();
    });

    it('telefone gravado com +55 abre a conversa com o número certo', async () => {
      await open({ driver: () => of(driver({ contact: { email: 'a@b.com', phone: '+55 11 98765-4321' } })) });
      expect(host().querySelector('[data-hero-whatsapp]')!.getAttribute('href')).toBe('https://wa.me/5511987654321');
    });

    it.each([
      ['551132654321', 'https://wa.me/551132654321'],
      ['55999999999', 'https://wa.me/5555999999999'],
    ])('telefone gravado %s abre %s', async (phone, link) => {
      await open({ driver: () => of(driver({ contact: { email: 'a@b.com', phone } })) });
      expect(host().querySelector('[data-hero-whatsapp]')!.getAttribute('href')).toBe(link);
    });

    it.each(['119', '119841233771', '+1 415 555 0100'])('telefone %s não é um número daqui: sem WhatsApp', async (phone) => {
      await open({ driver: () => of(driver({ contact: { email: 'a@b.com', phone } })) });
      expect(host().querySelector('[data-hero-whatsapp]')).toBeNull();
    });
  });

  describe('leituras que falham', () => {
    it('os aluguéis não abriram: diz e tenta de novo, nunca "não teve aluguéis"', async () => {
      const { list } = await open({ rentals: () => httpError(500) });
      expect(host().querySelector('[data-driver-hero]')).toBeNull();
      // Uma vez só: a linha diz, sem um cartão de erro repetindo em cima.
      expect(text('[data-history="rentals"]')).toContain('Não foi possível carregar.');
      expect(host().querySelector('app-load-failed')).toBeNull();
      expect(text()).not.toContain('ainda não teve aluguéis');
      list.mockImplementation(() => of({ content: [] }));
      await click('[data-history="rentals"]');
      expect(text('[data-driver-hero]')).toContain('Pronto para alugar');
    });

    it('o acesso da pessoa não cobre: a linha e o cartão somem, sem erro', async () => {
      await open({ rentals: staffNoAccess, fines: staffNoAccess, adjustments: staffNoAccess });
      for (const gone of ['[data-driver-hero]', '[data-load-retry]', '[data-history="rentals"]', '[data-history="fines"]', '[data-history="adjustments"]']) {
        expect(host().querySelector(gone), gone).toBeNull();
      }
    });

    it('sem acesso a nada, o Histórico inteiro some: não fica um cartão só com o título', async () => {
      await open({ rentals: staffNoAccess, fines: staffNoAccess, adjustments: staffNoAccess, inspections: staffNoAccess });
      expect(host().querySelector('app-driver-history')!.classList).toContain('hidden');
    });

    it('403 sem o código da equipe é falha: diz e deixa tentar de novo', async () => {
      await open({ rentals: () => httpError(403), fines: () => httpError(403), adjustments: () => httpError(403) });
      for (const row of ['rentals', 'fines', 'adjustments']) {
        expect(text(`[data-history="${row}"]`), row).toContain('Não foi possível carregar.');
      }
    });

    it('a página é dona da falha das leituras do lado: nenhuma abre aviso geral', async () => {
      const fines = vi.fn((_filters: unknown, _context?: HttpContext) => of({ content: [], total: 0 }));
      const adjustments = vi.fn((_query: unknown, _context?: HttpContext) => of({ page: { content: [], total: 0 } }));
      const inspections = vi.fn((_filters: unknown, _context?: HttpContext) => of({ content: [], total: 0 }));
      const detail = vi.fn((_id?: string, _context?: HttpContext) => of(charges()));
      const { list } = await open({ rentals: () => of({ content: [rental()] }), detail, fines, adjustments, inspections });
      expect(list).toHaveBeenCalledWith({ driverId: 'drv-1', size: 20, page: 0 }, { apart: true });
      for (const read of [fines, adjustments, inspections, detail]) {
        expect(read.mock.calls[0][1]?.get(OWNED_HTTP_ERRORS)).toBe(true);
      }
    });

    it('a falha do próprio motorista também é só da página', async () => {
      const { service } = await open();
      expect((service.getOne.mock.calls[0] as unknown as [string, HttpContext?])[1]?.get(OWNED_HTTP_ERRORS)).toBe(true);
    });

    it('multas não abriram: a linha diz e tenta de novo', async () => {
      const fines = vi.fn<() => Observable<unknown>>(() => httpError(500));
      await open({ fines });
      expect(text('[data-history="fines"]')).toContain('Não foi possível carregar.');
      fines.mockImplementation(() => of({ content: [], total: 0 }));
      await click('[data-history="fines"]');
      expect(text('[data-history="fines"]')).toContain('Nenhuma multa');
    });

    it.each([
      [404, 'Motorista não encontrado.'],
      [500, 'Não foi possível carregar o motorista.'],
    ])('erro %i do motorista: "%s", com tentar de novo', async (status, message) => {
      const { service } = await open({ driver: () => httpError(status) });
      expect(text('app-load-failed')).toContain(message);
      service.getOne.mockImplementation(() => of(driver()));
      await click('[data-load-retry]');
      expect(text()).toContain('João da Silva');
    });
  });

  describe('as cobranças do aluguel não abriram', () => {
    const list = () => of({ content: [rental()] });
    const inspections = () => of({ content: [{ id: 'ins-1', performedAt: '2026-12-08T10:00:00' }], total: 1 });

    it('a linha de pagamentos diz e tenta de novo; as vistorias continuam', async () => {
      const detail = vi.fn<() => Observable<RentalResponseDto>>(() => httpError(500));
      await open({ rentals: list, detail, inspections });
      expect(text('[data-history="payments"]')).toContain('Não foi possível carregar.');
      expect(text('[data-history="inspections"]')).toContain('Última em 08/12');
      detail.mockImplementation(() => of(charges({ status: 'PAID', in: -7 }, { status: 'PENDING', in: 1 })));
      await click('[data-history="payments"]');
      expect(text('[data-history="payments"]')).toContain('1 semana paga');
      expect(text('[data-driver-hero]')).toContain('Cobranças em dia');
    });

    it('403 sem o código da equipe também é falha', async () => {
      await open({ rentals: list, detail: () => httpError(403) });
      expect(text('[data-history="payments"]')).toContain('Tentar de novo');
    });

    it('só o "sem acesso" da equipe esconde: sem linha, sem erro no cartão', async () => {
      await open({ rentals: list, detail: staffNoAccess, inspections });
      expect(host().querySelector('[data-history="payments"]')).toBeNull();
      expect(text('[data-driver-hero]')).toContain('ABC-1D23, Fiat Argo');
      expect(text('[data-driver-hero]') + text('app-driver-history')).not.toContain('Não foi possível');
      expect(text('[data-history="inspections"]')).toContain('Última em 08/12');
    });
  });

  describe('o cartão Contato', () => {
    const row = () => host().querySelector<HTMLElement>('[data-contacts-row]')!;

    it('sem ninguém: uma linha só, rótulo e "Adicionar"', async () => {
      await open();
      expect(row().textContent!.replace(/\s+/g, ' ').trim()).toBe('Contatos de terceiros Adicionar');
      expect(row().matches('button[data-contact-add]')).toBe(true);
      expect(text()).not.toContain('Nenhum contato de terceiro cadastrado.');
    });

    it('com os 3 do limite a linha é só o rótulo', async () => {
      const contact = { fullName: 'Maria', phone: '11987654321', relationship: 'MOTHER' as const };
      await open({ driver: () => of(driver({ thirdPartyContacts: [1, 2, 3].map((n) => ({ ...contact, id: `c${n}` })) })) });
      expect(host().querySelector('[data-contact-add]')).toBeNull();
      expect(row().textContent!.trim()).toBe('Contatos de terceiros');
      expect(host().querySelectorAll('[data-contact-row]')).toHaveLength(3);
    });

    it('a folha usa os botões e a caixa de lista do app', async () => {
      await open();
      await click('[data-contact-add]');
      const page = host().ownerDocument;
      expect(page.querySelector('#driver-contact-relationship')!.closest('app-field-box')).not.toBeNull();
      expect(page.querySelector('[data-contact-submit]')!.hasAttribute('appButton')).toBe(true);
      expect(page.querySelector('[data-contact-cancel]')!.hasAttribute('appButton')).toBe(true);
    });
  });

  describe('os últimos aluguéis', () => {
    const page = () => host().ownerDocument;
    const many = Array.from({ length: 7 }, (_, i) =>
      rental({ id: `ren-${i}`, status: i ? 'COMPLETED' : 'ACTIVE', startDate: `2026-0${i + 1}-05`, endDate: `2026-0${i + 1}-25` }));
    const rows = () => [...page().querySelectorAll<HTMLAnchorElement>('[data-last-rental]')];

    it('mostra os 5 últimos com datas, carro, valor e situação, e "Ver todos" leva à lista dele', async () => {
      await open({ rentals: () => of({ content: many, total: 7 }) });
      await click('[data-history="rentals"]');
      expect(rows()).toHaveLength(5);
      const first = rows()[0].textContent!.replace(/\s+/g, ' ');
      expect(first).toContain('05/01/2026 a 25/01/2026');
      expect(first).toContain('ABC-1D23, Fiat Argo');
      expect(first).toContain('R$ 900,00');
      expect(first).toContain('Ativo');
      expect(rows()[1].getAttribute('href')).toBe('/alugueis/ren-1');
      expect(page().querySelector('[data-all-rentals]')!.getAttribute('href')).toBe('/alugueis?driverId=drv-1');
    });

    it('sem acesso a Cobranças, a linha não inventa valor', async () => {
      await open({ rentals: () => of({ content: [rental({ totalAmount: undefined })] }) });
      await click('[data-history="rentals"]');
      expect(rows()[0].textContent).not.toMatch(/NaN|R\$|—/);
    });
  });

  describe('histórico', () => {
    const adjustment = (id: string, status: string, inDays: number) => ({ id, status, description: `Ajuste ${id}`, amountCents: 80_00, dueDate: addDaysIso(today, inDays) });

    it('conta aluguéis, pagamentos e a última vistoria', async () => {
      await open({
        rentals: () => of({ content: [rental(), rental({ id: 'ren-0', status: 'COMPLETED' })], total: 2 }),
        detail: () => of(charges({ status: 'PAID', in: -14 }, { status: 'PAID', in: -7 }, { status: 'PENDING', in: 1 }, { status: 'PAID', in: -20, kind: 'CAUCAO' })),
        inspections: () => of({ content: [{ id: 'ins-1', performedAt: '2026-12-08T10:00:00' }], total: 1 }),
      });
      expect(text('[data-history="rentals"]')).toContain('1 ativo, 2 no total');
      expect(text('[data-history="payments"]')).toContain('2 semanas pagas');
      expect(text('[data-history="inspections"]')).toContain('Última em 08/12');
    });

    it('um ajuste atrasado mostra o valor; vários abrem a lista', async () => {
      const adjustments = vi.fn<() => Observable<unknown>>(() => of({ page: { content: [adjustment('a', 'PENDING', -1)], total: 1 } }));
      await open({ adjustments });
      expect(text('[data-history="adjustments"]')).toContain('Ajuste a, venceu em');
      expect(text('[data-history="adjustments"]')).toContain('Atrasada');
      TestBed.resetTestingModule();
      await open({ adjustments: () => of({ page: { content: [adjustment('a', 'PENDING', 1), adjustment('b', 'PENDING', 2)], total: 2 } }) });
      expect(text('[data-history="adjustments"]')).toContain('2 em aberto neste mês');
      await click('[data-history="adjustments"]');
      expect(host().ownerDocument.querySelectorAll('[data-adjustment]')).toHaveLength(2);
    });

    it('na folha dos ajustes, "vence" é só do que ainda vai vencer', async () => {
      const content = [adjustment('a', 'PENDING', -1), adjustment('b', 'PENDING', 2), adjustment('c', 'PAID', -5)];
      await open({ adjustments: () => of({ page: { content, total: 3 } }) });
      await click('[data-history="adjustments"]');
      const rows = [...host().ownerDocument.querySelectorAll('[data-adjustment] small')].map((r) => r.textContent!.trim());
      expect(rows.map((r) => r.replace(/ \d.*/, ''))).toEqual(['Venceu em', 'Vence em', 'Vencimento em']);
    });
  });

  it('a CNH vencida e a que vence logo têm situações diferentes', async () => {
    await open({ driver: () => of(driver({ licenseExpiry: addDaysIso(today, -1) })) });
    expect(text('[data-cnh-chip]')).toBe('Vencida');
    TestBed.resetTestingModule();
    await open({ driver: () => of(driver({ licenseExpiry: today })) });
    expect(text('[data-cnh-chip]')).toBe('Vence em breve');
  });

  it('em serviço, "Excluir" fica bloqueado e diz por quê', async () => {
    await open({ driver: () => of(driver({ status: 'WORKING' })) });
    await click('button[aria-label="Ações do motorista"]');
    expect(host().ownerDocument.body.textContent).toContain('Motorista em serviço não pode ser excluído. Encerre o aluguel primeiro.');
  });

  it('não mostra os códigos internos da empresa e do usuário', async () => {
    await open({ driver: () => of(driver({ userId: 'user-internal-id' })) });
    expect(host().innerHTML).not.toContain('company-internal-id');
    expect(host().innerHTML).not.toContain('user-internal-id');
  });

  describe('o endereço muda para outro motorista', () => {
    it('fecha o diálogo aberto e ignora a resposta do primeiro', async () => {
      const slow = new Subject<DriverResponse>();
      const { service, go } = await open({
        driver: (id) => (id === 'drv-1' ? of(driver({ status: 'SUSPENDED' })) : of(driver({ id, name: 'Maria Souza' }))),
      });
      service.changeStatus.mockImplementation(() => slow);
      await click('[data-hero-action]');
      const page = fixture.componentInstance as unknown as { confirmToggleStatus(): void; toggleStatusOpen(): boolean };
      page.confirmToggleStatus();
      await go('drv-2');
      expect(page.toggleStatusOpen()).toBe(false);
      slow.next(driver({ status: 'AVAILABLE' }));
      await settle();
      expect(text('h1')).toContain('Maria Souza');
    });

    it('a leitura do primeiro que chega atrasada não entra no segundo', async () => {
      const first = new Subject<DriverResponse>();
      const { go } = await open({ driver: (id) => (id === 'drv-1' ? first : of(driver({ id, name: 'Maria Souza' }))) });
      await go('drv-2');
      first.next(driver());
      await settle();
      expect(text()).toContain('Maria Souza');
      expect(text()).not.toContain('João da Silva');
    });
  });
});
