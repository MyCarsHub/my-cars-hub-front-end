import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../../services/api-error.service';
import { DriverService } from '../../../services/driver.service';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { FinesService } from '../../../services/fines.service';
import { NotificationService } from '../../../services/notification.service';
import { OwnersService } from '../../../services/owners.service';
import { VehiclesService } from '../../../services/vehicles.service';
import {
  EXPENSE_PAID_BY_BADGES,
  EXPENSE_PAID_BY_LABELS,
} from '../../../types/expense-paid-by.types';
import type { Fine, FineListItem } from '../../../types/fine.types';
import { addDaysIso } from '../../../utils/adjustments-view';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { FineDetail } from '../fine-detail';
import { FinesList } from '../fines-list';
import { FineResponsibilitySheet, LIVE_CHARGE_MESSAGE } from './fine-responsibility-sheet';
import { FineResponsibilitySubject, driverChargeRow } from './fine-responsibility';

/**
 * FEAT-0658 — "Quem assume a multa" (canvas telas 25 a 29): a pergunta na lista e no detalhe,
 * a folha de escolha, a cobrança Pix ao motorista, o estado depois da cobrança e o filtro
 * "A decidir". Contrato de FEAT-0657 (`PUT /v1/fines/{id}/responsibility`).
 */
const RENTAL = {
  id: 'rent-1',
  driverId: 'drv-1',
  status: 'ACTIVE',
  startDate: '2026-11-28',
  endDate: '2026-12-12',
};

const PENDING: Fine = {
  id: 'fine-1',
  createdDate: '2026-12-02T08:00:00',
  modifyDate: null,
  companyId: 'co-1',
  vehicleId: 'veh-1',
  driverId: 'drv-1',
  infractionCode: null,
  description: 'Excesso de velocidade até 20%',
  infractionDate: '2026-12-02T14:37:00',
  location: null,
  amountCents: 13_016,
  points: 4,
  severity: 'MEDIA',
  dueDate: null,
  status: 'PENDING',
  paidDate: null,
  notes: null,
  source: 'DIRECTD',
  rentalId: 'rent-1',
  rental: RENTAL,
  responsibilityPending: true,
  driverCharge: null,
};

const notifications = () => ({ error: vi.fn(), warning: vi.fn(), info: vi.fn(), success: vi.fn() });

function vehicleWith(ownerId: string | null) {
  return {
    getOne: vi.fn().mockReturnValue(
      of({ id: 'veh-1', plate: 'RTA2C81', brand: 'chevrolet', model: 'onix 1.0', ownerId }),
    ),
    list: vi.fn().mockReturnValue(of({ content: [] })),
  };
}

const owners = {
  get: vi.fn().mockReturnValue(of({ owner: { id: 'own-1', fullName: 'joão lima' }, vehicles: [] })),
};
const drivers = {
  getOne: vi.fn().mockReturnValue(of({ id: 'drv-1', name: 'carlos souza' })),
  list: vi.fn().mockReturnValue(of({ content: [{ id: 'drv-1', name: 'carlos souza' }] })),
};

@Component({
  imports: [FineResponsibilitySheet],
  template: `
    @if (open()) {
      <app-fine-responsibility-sheet
        [fine]="fine()"
        [start]="start()"
        (decided)="decided.set($event)"
        (closed)="open.set(false)"
      />
    }
  `,
})
class SheetHost {
  readonly open = signal(true);
  readonly fine = signal<FineResponsibilitySubject>(PENDING);
  readonly start = signal<'pick' | 'charge'>('pick');
  readonly decided = signal<Fine | null>(null);
}

async function mountSheet(opts: {
  decide: ReturnType<typeof vi.fn>;
  ownerId?: string | null;
  fine?: FineResponsibilitySubject;
  start?: 'pick' | 'charge';
}) {
  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    imports: [SheetHost],
    providers: [
      provideNoopAnimations(),
      ApiErrorService,
      { provide: FinesService, useValue: { decideResponsibility: opts.decide } },
      { provide: VehiclesService, useValue: vehicleWith(opts.ownerId ?? null) },
      { provide: OwnersService, useValue: owners },
      { provide: DriverService, useValue: drivers },
      { provide: NotificationService, useValue: notifications() },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(SheetHost);
  if (opts.fine) fixture.componentInstance.fine.set(opts.fine);
  if (opts.start) fixture.componentInstance.start.set(opts.start);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const click = async (selector: string) => {
    (el.querySelector(selector) as HTMLElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { fixture, el, click };
}

describe('FEAT-0658 — Quem assume a multa', () => {
  afterEach(() => TestBed.resetTestingModule());

  describe('pergunta pendente', () => {
    it('detalhe: cartão pintado com o primeiro nome, o aluguel e a hora; chip e "Quem assume"', async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [FineDetail],
        providers: [
          provideRouter([]),
          provideNoopAnimations(),
          ApiErrorService,
          { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'fine-1' } } } },
          { provide: FinesService, useValue: { getOne: vi.fn().mockReturnValue(of(PENDING)) } },
          { provide: VehiclesService, useValue: vehicleWith(null) },
          { provide: OwnersService, useValue: owners },
          { provide: DriverService, useValue: drivers },
          { provide: NotificationService, useValue: notifications() },
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(FineDetail);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;

      const card = el.querySelector('[data-responsibility-card]') as HTMLElement;
      expect(card.textContent).toContain('Decisão pendente');
      expect(card.textContent).toContain('Quem vai assumir esta multa?');
      expect(card.textContent).toContain(
        'Carlos estava com o carro: aluguel de 28/11 a 12/12. A infração foi em 02/12, às 14:37.',
      );
      expect(el.querySelector('[data-responsibility-chip]')?.textContent).toContain('Quem assume: a decidir');
      expect(el.querySelector('[data-who-takes-on]')?.textContent).toContain('A decidir');

      (card.querySelector('[data-responsibility-choose]') as HTMLButtonElement).click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(document.body.textContent).toContain('A empresa paga. Entra nas despesas do carro.');
    });

    it('detalhe decidido: sem cartão e sem chip', async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [FineDetail],
        providers: [
          provideRouter([]),
          provideNoopAnimations(),
          ApiErrorService,
          { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'fine-1' } } } },
          {
            provide: FinesService,
            useValue: {
              getOne: vi.fn().mockReturnValue(of({ ...PENDING, responsibilityPending: false, paidBy: 'OWNER' })),
            },
          },
          { provide: VehiclesService, useValue: vehicleWith('own-1') },
          { provide: DriverService, useValue: drivers },
          { provide: NotificationService, useValue: notifications() },
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(FineDetail);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('[data-responsibility-card]')).toBeNull();
      expect(el.querySelector('[data-responsibility-chip]')).toBeNull();
      expect(el.querySelector('[data-who-takes-on]')?.textContent).toContain('Proprietário');
      expect(el.textContent).toContain('Pago pelo proprietário');
      expect(el.querySelector('[data-link="charge-driver"]')?.textContent).toContain('O proprietário assume');
    });

    describe('lista', () => {
      const ITEM: FineListItem = {
        id: 'fine-1',
        vehicleId: 'veh-1',
        driverId: 'drv-1',
        description: 'Excesso de velocidade até 20%',
        infractionDate: '2026-12-02T14:37:00',
        amountCents: 13_016,
        severity: 'MEDIA',
        status: 'PENDING',
        dueDate: null,
        createdDate: '2026-12-02T08:00:00',
        rental: RENTAL,
        responsibilityPending: true,
      };
      let list: ReturnType<typeof vi.fn>;
      let navigate: ReturnType<typeof vi.fn>;

      async function mountList() {
        TestBed.resetTestingModule();
        list = vi.fn().mockReturnValue(of({ content: [ITEM], total: 1 }));
        await TestBed.configureTestingModule({
          imports: [FinesList],
          providers: [
            provideRouter([]),
            provideNoopAnimations(),
            { provide: FineLookupSettingsService, useValue: { get: () => throwError(() => new Error('off')) } },
            {
              provide: FinesService,
              useValue: {
                items: signal<FineListItem[]>([ITEM]),
                loading: signal(false),
                error: signal<string | null>(null),
                page: signal(0),
                size: signal(20),
                total: signal(1),
                list,
                summary: () =>
                  of({
                    openCount: 1, openCents: 13_016, passedToDriverCount: 0, passedToDriverCents: 0,
                    dueSoonCount: 0, dueSoonCents: 0, paidThisMonthCount: 0, paidThisMonthCents: 0,
                    responsibilityPendingCount: 3,
                  }),
              },
            },
            { provide: VehiclesService, useValue: vehicleWith(null) },
            { provide: DriverService, useValue: drivers },
            { provide: OwnersService, useValue: owners },
            { provide: NotificationService, useValue: notifications() },
          ],
        }).compileComponents();
        const fixture = TestBed.createComponent(FinesList);
        navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        return fixture;
      }

      it('a linha pergunta com o primeiro nome e o período; o chip "A decidir" aparece', async () => {
        const fixture = await mountList();
        const el = fixture.nativeElement as HTMLElement;
        const asks = el.querySelectorAll('[data-responsibility-ask]');
        expect(asks.length).toBe(2); // cartão (celular) e tabela (computador)
        expect(asks[0].textContent).toContain('Quem vai assumir esta multa?');
        expect(asks[0].textContent).toContain('Carlos estava com o carro · aluguel de 28/11 a 12/12');
        expect(el.querySelector('[data-responsibility-chip]')?.textContent).toContain('A decidir');
      });

      it('"Escolher quem assume" abre a folha sem abrir a multa', async () => {
        const fixture = await mountList();
        const el = fixture.nativeElement as HTMLElement;
        (el.querySelector('[data-responsibility-choose]') as HTMLButtonElement).click();
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        expect(navigate).not.toHaveBeenCalled();
        expect(document.body.querySelector('[data-responsibility-options]')).not.toBeNull();
      });

      it('chip "A decidir · N" filtra por responsibilityPending=true, sem status', async () => {
        const fixture = await mountList();
        const el = fixture.nativeElement as HTMLElement;
        const chips = Array.from(
          el.querySelectorAll<HTMLButtonElement>('[aria-label="Filtrar por status"] [role="radio"]'),
        );
        const decide = chips.find((c) => c.textContent?.includes('A decidir'))!;
        expect(decide.textContent?.trim()).toBe('A decidir · 3');
        decide.click();
        fixture.detectChanges();
        const last = list.mock.calls[list.mock.calls.length - 1][0];
        expect(last).toMatchObject({ responsibilityPending: true, page: 0 });
        expect(last.status).toBeUndefined();
      });
    });
  });

  describe('folha de escolha', () => {
    it('Locadora salva na hora com paidBy COMPANY e fecha', async () => {
      const decide = vi.fn().mockReturnValue(of({ ...PENDING, responsibilityPending: false }));
      const { fixture, click } = await mountSheet({ decide });
      await click('[data-option="COMPANY"]');
      expect(document.body.querySelector('[data-action="confirm-pick"]')?.textContent).toContain('Salvar');
      await click('[data-action="confirm-pick"]');
      expect(decide).toHaveBeenCalledTimes(1);
      expect(decide).toHaveBeenCalledWith('fine-1', { paidBy: 'COMPANY' });
      expect(fixture.componentInstance.decided()?.responsibilityPending).toBe(false);
    });

    it('Proprietário some quando o carro não tem proprietário', async () => {
      const { el } = await mountSheet({ decide: vi.fn(), ownerId: null });
      expect(el.querySelector('[data-option="OWNER"]')).toBeNull();
      expect(el.querySelector('[data-option="COMPANY"]')).not.toBeNull();
      expect(el.querySelector('[data-option="DRIVER"]')).not.toBeNull();
    });

    it('Proprietário aparece com o nome quando o carro tem proprietário, e manda OWNER', async () => {
      const decide = vi.fn().mockReturnValue(of(PENDING));
      const { el, click } = await mountSheet({ decide, ownerId: 'own-1' });
      const owner = el.querySelector('[data-option="OWNER"]') as HTMLElement;
      expect(owner.textContent).toContain('Proprietário');
      expect(owner.textContent).toContain('João Lima, proprietário do carro, paga.');
      await click('[data-option="OWNER"]');
      await click('[data-action="confirm-pick"]');
      expect(decide).toHaveBeenCalledWith('fine-1', { paidBy: 'OWNER' });
    });

    it('Motorista continua para a cobrança: valor da multa, vencimento em 7 dias e só Pix', async () => {
      const { el, click } = await mountSheet({ decide: vi.fn() });
      await click('[data-option="DRIVER"]');
      expect(el.querySelector('[data-action="confirm-pick"]')?.textContent).toContain('Continuar');
      await click('[data-action="confirm-pick"]');
      expect(el.textContent).toContain('Gerar cobrança para o motorista?');
      expect(el.textContent).toContain('Cobrança avulsa para Carlos Souza na sua conta Asaas.');
      const amount = el.querySelector('#fine-charge-amount') as HTMLInputElement;
      expect(amount.value).toBe('130,16');
      expect(amount.type).toBe('text');
      const due = el.querySelector('#fine-charge-due') as HTMLInputElement;
      expect(due.value).toBe(addDaysIso(todayInBusinessTz(), 7));
      const method = el.querySelector('[data-charge-method]') as HTMLElement;
      expect(method.textContent).toContain('Pix');
      expect(method.textContent).not.toContain('Boleto');
      expect(el.querySelector('[data-action="confirm-charge"]')?.textContent).toContain('Gerar cobrança de R$ 130,16');
    });

    it('"Agora não" salva Motorista sem cobrança', async () => {
      const decide = vi.fn().mockReturnValue(of(PENDING));
      const { click } = await mountSheet({ decide });
      await click('[data-option="DRIVER"]');
      await click('[data-action="confirm-pick"]');
      await click('[data-action="skip-charge"]');
      expect(decide).toHaveBeenCalledWith('fine-1', { paidBy: 'DRIVER' });
    });
  });

  describe('cobrança', () => {
    it('sucesso: manda DRIVER com centavos e vencimento', async () => {
      const charged: Fine = {
        ...PENDING,
        responsibilityPending: false,
        paidBy: 'DRIVER',
        driverCharge: { id: 'adj-1', status: 'PENDING', amountCents: 13_016, dueDate: '2026-12-21' },
      };
      const decide = vi.fn().mockReturnValue(of(charged));
      const { fixture, click } = await mountSheet({ decide });
      await click('[data-option="DRIVER"]');
      await click('[data-action="confirm-pick"]');
      await click('[data-action="confirm-charge"]');
      expect(decide).toHaveBeenCalledTimes(1);
      expect(decide).toHaveBeenCalledWith('fine-1', {
        paidBy: 'DRIVER',
        charge: { amountCents: 13_016, dueDate: addDaysIso(todayInBusinessTz(), 7) },
      });
      expect(fixture.componentInstance.decided()?.driverCharge?.id).toBe('adj-1');
    });

    it('erro: a mensagem do servidor fica dentro da folha, que segue aberta', async () => {
      const decide = vi.fn().mockReturnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: { message: 'A conta Asaas da locadora não está conectada.' },
            }),
        ),
      );
      const { fixture, el, click } = await mountSheet({ decide });
      await click('[data-option="DRIVER"]');
      await click('[data-action="confirm-pick"]');
      await click('[data-action="confirm-charge"]');
      expect(fixture.componentInstance.open()).toBe(true);
      expect(fixture.componentInstance.decided()).toBeNull();
      expect(el.querySelector('[role="alert"], app-alert-banner')?.textContent?.trim().length).toBeGreaterThan(0);
      expect((el.querySelector('[data-action="confirm-charge"]') as HTMLButtonElement).disabled).toBe(false);
    });

    it('duplo clique: um envio só enquanto o primeiro está no ar', async () => {
      const inFlight = new Subject<Fine>();
      const decide = vi.fn().mockReturnValue(inFlight);
      const { el, click } = await mountSheet({ decide });
      await click('[data-option="DRIVER"]');
      await click('[data-action="confirm-pick"]');
      const go = el.querySelector('[data-action="confirm-charge"]') as HTMLButtonElement;
      go.click();
      go.click();
      await click('[data-action="confirm-charge"]');
      expect(decide).toHaveBeenCalledTimes(1);
      expect(go.disabled).toBe(true);
      expect(go.textContent).toContain('Gerando…');
    });

    it('troca com cobrança viva: mensagem própria, folha aberta', async () => {
      const decide = vi.fn().mockReturnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: {
                message: 'Esta multa já tem uma cobrança ao motorista. Cancele a cobrança antes de mudar quem assume.',
                fieldErrors: {
                  paidBy: 'Esta multa já tem uma cobrança ao motorista. Cancele a cobrança antes de mudar quem assume.',
                },
              },
            }),
        ),
      );
      const { fixture, el, click } = await mountSheet({ decide });
      await click('[data-option="COMPANY"]');
      await click('[data-action="confirm-pick"]');
      expect(fixture.componentInstance.open()).toBe(true);
      expect(el.textContent).toContain(LIVE_CHARGE_MESSAGE);
    });

    it('409 também vira a mensagem da cobrança ativa', async () => {
      const decide = vi.fn().mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'Conflict' } })),
      );
      const { el, click } = await mountSheet({ decide, ownerId: 'own-1' });
      await click('[data-option="OWNER"]');
      await click('[data-action="confirm-pick"]');
      expect(el.textContent).toContain(LIVE_CHARGE_MESSAGE);
    });

    it('"Voltar" leva da cobrança de volta à escolha', async () => {
      const decide = vi.fn();
      const { el, click } = await mountSheet({ decide });
      await click('[data-option="DRIVER"]');
      await click('[data-action="confirm-pick"]');
      expect(el.querySelector('#fine-charge-amount')).not.toBeNull();
      await click('[data-action="back"]');
      expect(el.querySelector('[data-responsibility-options]')).not.toBeNull();
      expect(el.querySelector('[data-option="DRIVER"]')?.getAttribute('aria-pressed')).toBe('true');
      expect(decide).not.toHaveBeenCalled();
    });

    it('aberta pela linha "Cobrar do motorista": começa na cobrança e "Agora não" só fecha', async () => {
      const decide = vi.fn();
      const { fixture, el, click } = await mountSheet({
        decide,
        start: 'charge',
        fine: { ...PENDING, responsibilityPending: false, paidBy: 'DRIVER' },
      });
      expect(el.textContent).toContain('Gerar cobrança para o motorista?');
      expect(el.querySelector('[data-action="back"]')).toBeNull();
      await click('[data-action="skip-charge"]');
      await new Promise((r) => setTimeout(r, 250));
      fixture.detectChanges();
      expect(decide).not.toHaveBeenCalled();
    });
  });

  describe('estado depois da decisão (Ligada a)', () => {
    const base = { ...PENDING, responsibilityPending: false };

    it('Motorista sem cobrança: a linha destrava e oferece cobrar', () => {
      expect(driverChargeRow({ ...base, paidBy: 'DRIVER' })).toEqual({ kind: 'offer' });
    });

    it('sem aluguel na data: o texto segue quem assume, nunca "a locadora" para o proprietário', () => {
      expect(driverChargeRow({ ...base, rental: null })).toEqual({
        kind: 'locked',
        text: 'Sem aluguel na data: a locadora assume',
      });
      expect(driverChargeRow({ ...base, rental: null, paidBy: 'OWNER' })).toEqual({
        kind: 'locked',
        text: 'Sem aluguel na data: o proprietário assume',
      });
      expect(driverChargeRow({ ...base, rental: null, paidBy: 'DRIVER' })).toEqual({
        kind: 'locked',
        text: 'Sem aluguel na data: não dá para gerar a cobrança',
      });
    });

    it('cobrança viva (pendente, paga, emitindo) fica como "charged"', () => {
      for (const status of ['ISSUING', 'PENDING', 'PAST_DUE', 'PAID', 'DISPUTED']) {
        const charge = { id: 'adj-1', status, amountCents: 13_016, dueDate: '2026-12-21' };
        expect(driverChargeRow({ ...base, paidBy: 'DRIVER', driverCharge: charge }).kind).toBe('charged');
      }
    });

    it('cobrança encerrada (cancelada, falha, não emitida, estornada) aparece como encerrada', () => {
      for (const status of ['CANCELED', 'FAILED', 'ISSUE_FAILED', 'REFUNDED']) {
        const charge = { id: 'adj-1', status, amountCents: 13_016, dueDate: '2026-12-21' };
        const row = driverChargeRow({ ...base, paidBy: 'DRIVER', driverCharge: charge });
        expect(row.kind).toBe('ended');
      }
    });

    it('com cobrança: link para a cobrança, chip de status e o Pix', async () => {
      TestBed.resetTestingModule();
      const charged: Fine = {
        ...base,
        paidBy: 'DRIVER',
        driverCharge: {
          id: 'adj-1',
          status: 'PENDING',
          amountCents: 13_016,
          dueDate: '2999-12-21',
          pixUrl: 'https://www.asaas.com/i/abc',
        },
      };
      await TestBed.configureTestingModule({
        imports: [FineDetail],
        providers: [
          provideRouter([]),
          provideNoopAnimations(),
          ApiErrorService,
          { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'fine-1' } } } },
          { provide: FinesService, useValue: { getOne: vi.fn().mockReturnValue(of(charged)) } },
          { provide: VehiclesService, useValue: vehicleWith(null) },
          { provide: DriverService, useValue: drivers },
          { provide: NotificationService, useValue: notifications() },
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(FineDetail);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      const row = el.querySelector('a[data-link="driver-charge"]') as HTMLAnchorElement;
      expect(row.getAttribute('href')).toBe('/ajustes/adj-1');
      expect(row.textContent).toContain('Cobrança ao motorista');
      expect(row.textContent?.replace(/\u00a0/g, ' ')).toContain('R$ 130,16 · vence 21/12 · Pix');
      expect(row.querySelector('[data-charge-status]')?.textContent).toContain('Pendente');
      const pix = el.querySelector('a[data-link="driver-charge-pix"]') as HTMLAnchorElement;
      expect(pix.getAttribute('href')).toBe('https://www.asaas.com/i/abc');
      expect(pix.getAttribute('target')).toBe('_blank');
      expect(el.querySelector('[data-link="charge-driver"]')).toBeNull();
    });

    it('cobrança cancelada: segue à vista como encerrada, sem Pix, e "Cobrar do motorista" volta a valer', async () => {
      TestBed.resetTestingModule();
      const canceled: Fine = {
        ...base,
        paidBy: 'DRIVER',
        driverCharge: { id: 'adj-1', status: 'CANCELED', amountCents: 13_016, dueDate: '2999-12-21', pixUrl: null },
      };
      await TestBed.configureTestingModule({
        imports: [FineDetail],
        providers: [
          provideRouter([]),
          provideNoopAnimations(),
          ApiErrorService,
          { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'fine-1' } } } },
          { provide: FinesService, useValue: { getOne: vi.fn().mockReturnValue(of(canceled)) } },
          { provide: VehiclesService, useValue: vehicleWith(null) },
          { provide: DriverService, useValue: drivers },
          { provide: NotificationService, useValue: notifications() },
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(FineDetail);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      const row = el.querySelector('a[data-link="driver-charge"]') as HTMLAnchorElement;
      expect(row.querySelector('[data-charge-status]')?.textContent).toContain('Cancelada');
      expect(el.querySelector('a[data-link="driver-charge-pix"]')).toBeNull();
      const offer = el.querySelector('[data-link="charge-driver"]') as HTMLElement;
      expect(offer.tagName).toBe('BUTTON');
      expect(offer.classList.contains('list-row-locked')).toBe(false);
      expect(offer.textContent).toContain('A cobrança anterior foi encerrada. Dá para gerar outra.');
      expect(el.textContent).not.toContain('ainda não é possível');
      offer.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(el.textContent).toContain('Gerar cobrança para o motorista?');
    });
  });

  it('excluir com cobrança viva: o 409 aparece na página com a mensagem do servidor', async () => {
    TestBed.resetTestingModule();
    const msg = 'Cancele a cobrança do motorista antes de excluir esta multa.';
    const remove = vi.fn().mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { message: msg } })),
    );
    await TestBed.configureTestingModule({
      imports: [FineDetail],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ApiErrorService,
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'fine-1' } } } },
        {
          provide: FinesService,
          useValue: { getOne: vi.fn().mockReturnValue(of({ ...PENDING, responsibilityPending: false })), remove },
        },
        { provide: VehiclesService, useValue: vehicleWith(null) },
        { provide: DriverService, useValue: drivers },
        { provide: NotificationService, useValue: notifications() },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(FineDetail);
    fixture.detectChanges();
    await fixture.whenStable();
    (fixture.componentInstance as unknown as { confirmDelete: () => void }).confirmDelete();
    fixture.detectChanges();
    expect(remove).toHaveBeenCalledWith('fine-1');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(msg);
  });

  it('o rótulo do proprietário: "Proprietário" e "Pago pelo proprietário", nunca "Dono"', () => {
    expect(EXPENSE_PAID_BY_LABELS.OWNER).toBe('Proprietário');
    expect(EXPENSE_PAID_BY_BADGES.OWNER).toBe('Pago pelo proprietário');
    expect(Object.values(EXPENSE_PAID_BY_LABELS).join(' ')).not.toMatch(/dono/i);
  });
});
