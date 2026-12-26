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
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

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
    it('detalhe pendente: o cartão "Quem paga" diz A decidir e o Próximo passo abre a folha', async () => {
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

      expect(el.querySelector('[data-kpi="who-pays"]')?.textContent).toContain('A decidir');
      expect(el.querySelector('[data-step="who"]')?.getAttribute('data-state')).toBe('current');

      (el.querySelector('[data-next-action="decide"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(document.body.textContent).toContain('A empresa paga. Entra nas despesas do carro.');
    });

    it('detalhe decidido: o cartão diz quem paga e o Próximo passo não pede decisão', async () => {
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
      expect(el.querySelector('[data-kpi="who-pays"]')?.textContent).toContain('Proprietário');
      expect(el.querySelector('[data-next-action="decide"]')).toBeNull();
      expect(el.querySelector('[data-next-action="charge"]')).toBeNull();
      expect(el.querySelector('[data-step="who"]')?.textContent).toContain('Quem paga: Proprietário');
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

      /**
       * "Decidir quem paga" mora no ⋮ da linha pendente (`data-fine-decide`), que só põe as ações
       * na página quando abre: abre os menus um a um até achar.
       */
      async function openDecide(fixture: Awaited<ReturnType<typeof mountList>>): Promise<HTMLElement | null> {
        const el = fixture.nativeElement as HTMLElement;
        const triggers = Array.from(el.querySelectorAll<HTMLButtonElement>('app-actions-menu button[aria-haspopup="menu"]'));
        for (const trigger of triggers) {
          trigger.click();
          fixture.detectChanges();
          await fixture.whenStable();
          fixture.detectChanges();
          const decide = el.querySelector<HTMLElement>('[data-fine-decide]');
          if (decide) return decide;
          trigger.click();
          fixture.detectChanges();
        }
        return null;
      }

      // Redesenho 15/12 (MultRedLista + MultRedQuemPaga): a pergunta inline e o chip
      // "A decidir · N" saem; a linha pendente ganha a ação "Decidir quem paga".
      it('a linha pendente oferece "Decidir quem paga", sem a pergunta inline', async () => {
        const fixture = await mountList();
        const el = fixture.nativeElement as HTMLElement;
        expect(el.querySelector('[data-responsibility-ask]')).toBeNull();
        expect(el.textContent).not.toContain('Quem vai assumir esta multa?');
        const decide = await openDecide(fixture);
        expect(decide?.textContent?.trim()).toBe('Decidir quem paga');
      });

      it('"Decidir quem paga" abre a folha Quem paga sem abrir a multa', async () => {
        const fixture = await mountList();
        const decide = await openDecide(fixture);
        decide?.click();
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        expect(navigate).not.toHaveBeenCalled();
        expect(document.body.textContent).toContain('Quem paga esta multa?');
        expect(document.body.querySelector('[data-responsibility-options]')).not.toBeNull();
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

    it('Motorista abre a cobrança no mesmo modal: valor da multa, vencimento em 7 dias e só Pix', async () => {
      const { el, click } = await mountSheet({ decide: vi.fn() });
      expect(el.textContent).toContain('Quem paga esta multa?');
      expect(el.querySelector('[data-fine-subject]')?.textContent).toContain('RTA-2C81');
      expect(el.querySelector('#fine-charge-amount')).toBeNull();
      await click('[data-option="DRIVER"]');
      expect(el.querySelector('[data-action="confirm-pick"]')).toBeNull();
      expect(el.querySelector('[data-action="skip-charge"]')?.textContent).toContain('Só registrar');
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

    it('"Só registrar" salva Motorista sem cobrança', async () => {
      const decide = vi.fn().mockReturnValue(of(PENDING));
      const { click } = await mountSheet({ decide });
      await click('[data-option="DRIVER"]');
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

    it('409 da cobrança de pé também vira a mensagem da cobrança ativa', async () => {
      const message = 'Cancele a cobrança do motorista antes de mudar quem assume a multa.';
      const decide = vi.fn().mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 409, error: { message, fieldErrors: { driverCharge: message } } })),
      );
      const { el, click } = await mountSheet({ decide, ownerId: 'own-1' });
      await click('[data-option="OWNER"]');
      await click('[data-action="confirm-pick"]');
      expect(el.textContent).toContain(LIVE_CHARGE_MESSAGE);
    });

    it('trocar de Motorista para Locadora fecha a cobrança e volta o Salvar', async () => {
      const decide = vi.fn();
      const { el, click } = await mountSheet({ decide });
      await click('[data-option="DRIVER"]');
      expect(el.querySelector('#fine-charge-amount')).not.toBeNull();
      await click('[data-option="COMPANY"]');
      expect(el.querySelector('#fine-charge-amount')).toBeNull();
      expect(el.querySelector('[data-action="confirm-pick"]')?.textContent).toContain('Salvar');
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
      expect(el.textContent).toContain('Cobrança avulsa para Carlos Souza na sua conta Asaas.');
      expect(el.querySelector('[data-responsibility-options]')).toBeNull();
      await click('[data-action="skip-charge"]');
      await new Promise((r) => setTimeout(r, 250));
      fixture.detectChanges();
      expect(decide).not.toHaveBeenCalled();
    });
  });

  describe('estado depois da decisão (Histórico e Próximo passo)', () => {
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
      const step = el.querySelector('[data-step="charge"]') as HTMLElement;
      expect(step.getAttribute('data-state')).toBe('done');
      expect(step.textContent).toContain('Cobrança ao motorista');
      expect(step.textContent?.replace(/\u00a0/g, ' ')).toContain('R$ 130,16 · vence 21/12 · Pix');
      expect(step.querySelector('[data-charge-status]')?.textContent).toContain('Pendente');
      const row = step.querySelector('a[data-link="driver-charge"]') as HTMLAnchorElement;
      expect(row.getAttribute('href')).toBe('/ajustes/adj-1');
      const pix = el.querySelector('a[data-link="driver-charge-pix"]') as HTMLAnchorElement;
      expect(pix.getAttribute('href')).toBe('https://www.asaas.com/i/abc');
      expect(pix.getAttribute('target')).toBe('_blank');
      expect(el.querySelector('[data-next-action="charge"]')).toBeNull();
      expect(el.querySelector('[data-next-action]')?.getAttribute('data-next-action')).toBe('open-charge');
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
      const step = el.querySelector('[data-step="charge"]') as HTMLElement;
      expect(step.querySelector('[data-charge-status]')?.textContent).toContain('Cancelada');
      expect(step.querySelector('a[data-link="driver-charge"]')).not.toBeNull();
      expect(el.querySelector('a[data-link="driver-charge-pix"]')).toBeNull();
      const offer = el.querySelector('[data-next-action="charge"]') as HTMLButtonElement;
      expect(offer.textContent).toContain('Cobrar do motorista');
      expect(el.querySelector('[data-fine-next-step]')?.textContent).toContain('A cobrança ao motorista foi encerrada.');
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
    expect(remove).toHaveBeenCalledWith('fine-1', expect.anything());
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(msg);
  });

  it('o rótulo do proprietário: "Proprietário" e "Pago pelo proprietário", nunca "Dono"', () => {
    expect(EXPENSE_PAID_BY_LABELS.OWNER).toBe('Proprietário');
    expect(EXPENSE_PAID_BY_BADGES.OWNER).toBe('Pago pelo proprietário');
    expect(Object.values(EXPENSE_PAID_BY_LABELS).join(' ')).not.toMatch(/dono/i);
  });
});
