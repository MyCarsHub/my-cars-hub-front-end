import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Router, provideRouter } from '@angular/router';
import { EMPTY, NEVER, Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CompanyContactGate } from '../../../services/company-contact-gate.service';
import { DriverService } from '../../../services/driver.service';
import { OWNED_HTTP_ERRORS } from '../../../services/http-errors.context';
import { NotificationService } from '../../../services/notification.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { lookProviders } from '../../../services/ui-next.testing';
import { AsaasIntegrationService } from '../../company-settings/integrations/asaas-integration.service';
import { ContractTemplateService } from '../../company-settings/contract-template/contract-template-service';
import { RentalService } from '../rental.service';
import { RentalCreate } from './rental-create';
import { signInOwner } from '../../../services/staff-access.testing';

/** O que só existe com a chave ligada: a barra de baixo, "Aluguel criado" e "A internet caiu". */
const PREVIEW = {
  automaticCharge: true, willCreateInGateway: true, totalCents: 60_000, gatewayCount: 1, localCount: 0,
  firstDueDate: '2026-11-24', blocker: null,
  charges: [{ kind: 'RENTAL_PERIOD', index: 0, dueDate: '2026-11-24', amountCents: 60_000, destination: 'ASAAS', instalmentIndex: 1, instalmentCount: 1 }],
};
const CARS = { content: [{ id: 'veh-1', plate: 'TST0K20', brand: 'Renault', model: 'Logan', sold: false, photoUrl: 'https://fotos.test/logan.jpg' }] };
const OFFLINE = () => throwError(() => new HttpErrorResponse({ status: 0 }));

interface Page {
  form: { patchValue(v: unknown): void; getRawValue(): { periodRateReais: string } };
  create(): void;
  confirmCreate(): void;
}

describe('RentalCreate no visual novo', () => {
  let fixture: ComponentFixture<RentalCreate>;
  let preflight: () => Observable<unknown>;
  let answer: () => Observable<unknown>;
  let gate: () => Observable<boolean>;
  const vehicles = {
    list: vi.fn((_: unknown) => of(CARS)),
    getOne: () => EMPTY,
  };
  const rentals = {
    readiness: () => of({ missing: [] }),
    preflight: vi.fn(() => preflight()),
    chargePreview: vi.fn(() => of(PREVIEW)),
    create: vi.fn(() => answer()),
  };
  /** Com a resposta dada, um toque na cena leva ao resultado. */
  async function skipScene(): Promise<void> {
    find('sending-skip')?.click();
    await settle();
  }
  const page = (): Page => fixture.componentInstance as unknown as Page;
  const find = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);
  const button = (text: string): HTMLButtonElement =>
    [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as HTMLButtonElement;

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }

  async function open(next: boolean, fill = true): Promise<void> {
    TestBed.configureTestingModule({
      imports: [RentalCreate],
      providers: [
        ...lookProviders(next),
        provideRouter([{ path: '**', children: [] }]),
        { provide: VehiclesService, useValue: vehicles },
        { provide: DriverService, useValue: { list: () => of({ content: [{ id: 'drv-1', name: 'Joana Amostra', status: 'ACTIVE', licenseNumber: '1', licenseCategory: 'B', licenseExpiry: '2030-01-01' }] }) } },
        { provide: RentalService, useValue: rentals },
        { provide: AsaasIntegrationService, useValue: { status: signal({ connected: true }), load: () => of(null) } },
        { provide: ContractTemplateService, useValue: { get: () => EMPTY } },
        { provide: CompanyContactGate, useValue: { ensureComplete: () => gate(), readiness: () => of({ complete: true, missing: [], fillPath: '' }) } },
      ],
    });
    fixture = TestBed.createComponent(RentalCreate);
    await settle();
    if (!fill) return;
    page().form.patchValue({
      driverId: 'drv-1', vehicleId: 'veh-1', startDate: '2026-11-24', endDate: '2026-12-01', caucaoReais: '0,00',
      periodRateReais: '600,00', lateFineValue: '2', initialKm: '100', automaticCharge: true,
    });
    await settle();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-20T12:00:00-03:00'));
    vi.clearAllMocks();
    vehicles.list.mockImplementation(() => of(CARS));
    sessionStorage.clear();
    signInOwner();
    preflight = () => of({ ok: true, issues: [], warnings: [], limits: null });
    answer = () => of({ id: 'ren-1', chargeSync: null });
    gate = () => of(true);
  });
  afterEach(() => vi.useRealTimers());

  it('a foto do carro só é pedida com a chave ligada', async () => {
    await open(false, false);
    expect(vehicles.list.mock.calls.some(([p]) => 'includePhoto' in (p as object))).toBe(false);
    TestBed.resetTestingModule();
    vehicles.list.mockClear();
    await open(true, false);
    expect(vehicles.list.mock.calls[0][0]).toMatchObject({ size: 100, includePhoto: true });
  });

  it('com a lista a caminho o campo diz "Carregando…", nunca que não há veículo', async () => {
    vehicles.list.mockImplementation(() => NEVER as never);
    await open(true, false);
    expect(find('vehicle')?.textContent).toContain('Carregando…');
    expect(find('driver')?.textContent).not.toContain('Carregando…');
  });

  it.each([[true, true], [false, undefined]])('a conferência que falhou é dita só na página: visual novo %s', async (next, owned) => {
    await open(next);
    page().create();
    await settle();
    for (const call of [rentals.preflight, rentals.chargePreview]) {
      const [, context] = call.mock.calls[0] as unknown as [unknown, HttpContext | undefined];
      expect(context?.get(OWNED_HTTP_ERRORS)).toBe(owned);
    }
  });

  it('caução sem valor e sem data: a frase não deixa buraco', async () => {
    await open(true, false);
    expect(find('caucao-full')?.textContent).toContain('Tudo em uma cobrança só.');
  });

  it('enquanto a pergunta da locadora não responde, a barra corre no Confira; antes não existe', async () => {
    gate = () => NEVER;
    await open(true);
    page().create();
    await settle();
    expect(find('confirm-running')).toBeNull();
    page().confirmCreate();
    await settle();
    expect(find('confirm-running')).not.toBeNull();
  });

  it('a barra diz o que falta e, com valor e datas, as semanas e o total', async () => {
    await open(true, false);
    expect(find('create-bar-missing')?.textContent).toContain('Falta');
    fixture.destroy();
    TestBed.resetTestingModule();
    await open(true);
    page().form.patchValue({ endDate: '2026-12-08' });
    await settle();
    expect(find('create-bar-periods')?.textContent).toBe('2 semanas');
    expect(find('create-bar-total')?.textContent?.replace(/\s/g, ' ')).toBe('R$ 1.200,00');
  });

  it('sem a chave não há barra nova nem folha nova, e criado vai direto ao aluguel', async () => {
    await open(false);
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    expect(find('create-bar')).toBeNull();
    page().create();
    await settle();
    page().confirmCreate();
    await settle();
    expect(find('created-sheet')).toBeNull();
    expect(go).toHaveBeenCalledWith(['/alugueis', 'ren-1']);
  });

  it('criado: a folha diz quem retira qual carro e só "Abrir o aluguel" navega', async () => {
    await open(true);
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    page().create();
    await settle();
    page().confirmCreate();
    await settle();
    await skipScene();
    const text = find('created-sheet')?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(text).toContain('Joana retira o TST');
    expect(text).toContain('A cobrança sai sozinha');
    expect(text).toContain('R$ 600,00, a partir de 24/11');
    expect(go).not.toHaveBeenCalled();
    button('Abrir o aluguel').click();
    expect(go).toHaveBeenCalledExactlyOnceWith(['/alugueis', 'ren-1'], { state: { onboardingNextStep: true } });
  });

  it('cobrança que não saiu no Asaas é dita na folha', async () => {
    answer = () => of({ id: 'ren-1', chargeSync: { failed: 1 } });
    await open(true);
    page().create();
    await settle();
    page().confirmCreate();
    await settle();
    await skipScene();
    expect(find('created-sheet')?.textContent).toContain('1 cobrança não saiu');
    expect(find('created-sheet')?.textContent).not.toContain('sai sozinha');
  });

  it('a internet cai ao criar: nada se perde, e tentar de novo confere antes de um segundo POST', async () => {
    await open(true);
    const notes = TestBed.inject(NotificationService);
    answer = () => {
      notes.error('Sem conexão com o servidor.');
      return OFFLINE();
    };
    page().create();
    await settle();
    page().confirmCreate();
    await settle();
    expect(find('offline-sheet')?.textContent).toContain('Não deu para confirmar se o aluguel foi criado');
    expect(page().form.getRawValue().periodRateReais).toBe('600,00');
    // A folha já diz: o aviso solto de "sem conexão" não cobre os botões dela.
    expect(notes.notifications()).toEqual([]);
    button('Tentar agora').click();
    await settle();
    expect(rentals.preflight).toHaveBeenCalledTimes(2);
    expect(rentals.create).toHaveBeenCalledTimes(1);
    expect(find('confirm-sheet')).not.toBeNull();
  });

  it('a internet cai ao conferir: diz que nada foi criado', async () => {
    preflight = OFFLINE;
    await open(true);
    page().create();
    await settle();
    expect(find('offline-sheet')?.textContent).toContain('Nada foi criado');
    expect(rentals.create).not.toHaveBeenCalled();
  });

  async function createIt(): Promise<void> {
    page().create();
    await settle();
    page().confirmCreate();
    await settle();
  }
  const words = (id: string): string => find(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  it('já criado: nenhum caminho manda um segundo POST, e o botão passa a abrir o aluguel', async () => {
    await open(true);
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await createIt();
    await skipScene();
    button('Abrir o aluguel').click(); // a tela do aluguel ainda está carregando
    await settle();
    expect(words('create-submit')).toBe('Abrir o aluguel');
    expect(words('create-bar')).toContain('Aluguel criado');
    expect(words('create-bar')).toContain('Abrir');
    find('create-submit')!.click();
    await settle();
    page().confirmCreate();
    await settle();
    expect(rentals.preflight).toHaveBeenCalledTimes(1);
    expect(rentals.create).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledTimes(2);
  });

  it('o POST ficou sem resposta e a conferência também cai: continua "não deu para confirmar"', async () => {
    answer = OFFLINE;
    await open(true);
    await createIt();
    preflight = OFFLINE;
    button('Tentar agora').click();
    await settle();
    expect(words('offline-sheet')).toContain('Não deu para confirmar se o aluguel foi criado');
    expect(document.body.textContent).not.toContain('Nada foi criado');
  });

  it('o POST ficou sem resposta e a conferência recusa: não diz que nada foi criado', async () => {
    answer = OFFLINE;
    await open(true);
    await createIt();
    preflight = () => of({ ok: false, issues: [{ field: 'x', code: 'X', message: 'Recusado.', severity: 'BLOCKING' }] });
    button('Tentar agora').click();
    await settle();
    expect(words('blocked-sheet')).toContain('Recusado.');
    expect(words('blocked-sheet')).not.toContain('Nada foi criado');
    expect(words('blocked-sheet')).toContain('Veja em Aluguéis se ele já foi criado');
  });

  it.each([true, false])('a conferência passou mas o POST de antes segue sem resposta: nunca diz que nada foi criado (visual novo: %s)', async (next) => {
    answer = OFFLINE;
    await open(next);
    await createIt();
    page().create();
    await settle();
    expect(find('confirm-sheet')).not.toBeNull();
    preflight = OFFLINE;
    page().create();
    await settle();
    expect(words('check-failed')).toContain('Também não deu para confirmar se o aluguel foi criado');
    expect(document.body.textContent).not.toContain('Nada foi criado');
  });

  it.each([[true, 500], [true, 503], [false, 500], [false, 0]])('o POST caiu no servidor: visual novo %s, erro %s, não diz que nada foi criado', async (next, status) => {
    answer = () => throwError(() => new HttpErrorResponse({ status }));
    await open(next);
    await createIt();
    expect(words('blocked-sheet')).toContain('Veja em Aluguéis se ele já foi criado');
    expect(document.body.textContent).not.toContain('Nada foi criado');
  });

  it.each([true, false])('o servidor recusou: nada foi criado mesmo (visual novo: %s)', async (next) => {
    answer = () => throwError(() => new HttpErrorResponse({ status: 422 }));
    await open(next);
    await createIt();
    expect(words('blocked-sheet')).toContain('Nada foi criado');
  });

  describe('o que protege o envio', () => {
    it('a folha fechou com a pergunta da locadora aberta: sem corpo conferido, nada é enviado', async () => {
      const asked = new Subject<boolean>();
      gate = () => asked;
      await open(true);
      await createIt();
      (page() as unknown as { onConfirmClosed(exit: null): void }).onConfirmClosed(null);
      asked.next(true);
      await settle();
      expect(rentals.create).not.toHaveBeenCalled();
    });

    it('o formulário mudou no mesmo instante do toque: o corpo já não é o conferido e nada é enviado', async () => {
      await open(true);
      page().create();
      await settle();
      page().form.patchValue({ periodRateReais: '700,00' });
      page().confirmCreate();
      expect(rentals.create).not.toHaveBeenCalled();
    });

    it('a pergunta da locadora respondeu duas vezes: um POST só', async () => {
      gate = () => of(true, true);
      answer = () => NEVER;
      await open(true);
      await createIt();
      expect(rentals.create).toHaveBeenCalledTimes(1);
    });
  });

  it('sem a chave, a queda ao conferir e ao criar fica como hoje, sem a folha nova', async () => {
    preflight = OFFLINE;
    await open(false);
    page().create();
    await settle();
    expect(find('check-failed')).not.toBeNull();
    expect(find('offline-sheet')).toBeNull();
    preflight = () => of({ ok: true, issues: [], warnings: [], limits: null });
    answer = OFFLINE;
    await createIt();
    expect(find('blocked-sheet')).not.toBeNull();
    expect(find('offline-sheet')).toBeNull();
  });

  it('a folha sem internet só tira o aviso da conexão: outro erro continua na tela', async () => {
    preflight = OFFLINE;
    await open(true);
    const notes = TestBed.inject(NotificationService);
    notes.error('O arquivo não subiu.');
    notes.error('Sem conexão com o servidor.');
    page().create();
    await settle();
    expect(notes.notifications().map((n) => n.message)).toEqual(['O arquivo não subiu.']);
  });

  it('abrir o aluguel leva o "4 passos" do primeiro aluguel', async () => {
    await open(true);
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await createIt();
    await skipScene();
    button('Abrir o aluguel').click();
    expect(go).toHaveBeenCalledWith(['/alugueis', 'ren-1'], { state: { onboardingNextStep: true } });
  });

  it('a barra diz tudo o que falta mesmo com o total pronto, e só depois o total sem a caução', async () => {
    await open(true);
    page().form.patchValue({ driverId: '', lateFineValue: '' });
    await settle();
    expect(words('create-bar')).toContain('Faltam 2');
    expect(words('create-bar-missing')).toContain('Motorista e veículo e Condições de pagamento');
    page().form.patchValue({ driverId: 'drv-1', lateFineValue: '2', caucaoReais: '500,00' });
    await settle();
    expect(words('create-bar-total').replace(/\s/g, ' ')).toBe('R$ 600,00');
    expect(words('create-bar-periods')).toContain('sem a caução');
  });

  it.each([true, false])('a caução diz o dia em que vence de verdade (visual novo: %s)', async (next) => {
    await open(next);
    page().form.patchValue({ caucaoReais: '500,00', firstPaymentDate: '2026-11-28' });
    await settle();
    expect(words('caucao-full').replace(/\s/g, ' ')).toContain('Uma cobrança de R$ 500,00, com vencimento em 28/11.');
    page().form.patchValue({ firstPaymentDate: '' });
    await settle();
    expect(words('caucao-full')).toContain('com vencimento em 24/11.');
    page().form.patchValue({ automaticCharge: false });
    await settle();
    expect(words('caucao-full')).toContain('direto para você');
    expect(words('caucao-full')).not.toContain('cobrança');
  });

  it.each([true, false])('um rascunho estragado não impede a página de abrir (visual novo: %s)', async (next) => {
    sessionStorage.setItem('id', 'user');
    sessionStorage.setItem('selectedCompanyId', 'empresa');
    sessionStorage.setItem(
      'rentalCreateDraft:user:empresa',
      JSON.stringify({ v: 1, form: { notes: 'oi' }, parts: [null], selected: [], selectedFreq: 'WEEKLY' }),
    );
    await open(next, false);
    expect(find('driver')).not.toBeNull();
    expect(find('draft-restored')).toBeNull();
  });

  it('Confira: a frase do Asaas fica no rodapé, junto do botão', async () => {
    await open(true);
    page().create();
    await settle();
    expect(find('confirm-say')!.closest('footer')).not.toBeNull();
    expect(find('confirm-create')!.hasAttribute('appButton')).toBe(true);
  });

  describe('a cena "Criando o aluguel"', () => {
    const checks = (): number => document.querySelectorAll('[data-testid="sending-step"][data-done="true"]').length;
    const percent = (): number => Number(find('sending-percent')?.textContent ?? '-1');
    const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

    it('substitui o Confira enquanto o POST está em voo, com o que a pessoa escolheu', async () => {
      answer = () => NEVER;
      await open(true);
      await createIt();
      expect(find('confirm-sheet')).toBeNull();
      expect(words('sending-scene')).toContain('Criando o aluguel de Joana');
      expect(words('sending-scene')).toContain('Separar o carro');
      expect(words('sending-scene')).toContain('Preparar as cobranças');
      // `contractSource` MANUAL: este aluguel não gera contrato.
      expect(words('sending-scene')).not.toContain('Montar o contrato');
      expect(rentals.create).toHaveBeenCalledTimes(1);
    });

    it('sem resposta não há 100, nem o último certo, nem pular, nem fechar', async () => {
      answer = () => NEVER;
      await open(true);
      await createIt();
      await wait(1800);
      await settle();
      expect(percent()).toBeGreaterThan(40);
      expect(percent()).toBeLessThan(100);
      expect(checks()).toBe(1);
      expect(find('sending-skip')).toBeNull();
      expect(find('bottom-sheet-close')).toBeNull();
      expect(document.body.textContent).not.toContain('Aluguel criado');
    });

    it('a resposta chega: a cena termina sozinha no resultado', async () => {
      const server = new Subject<{ id: string; chargeSync: null }>();
      answer = () => server;
      await open(true);
      await createIt();
      server.next({ id: 'ren-1', chargeSync: null });
      await settle();
      expect(words('created-sheet')).not.toContain('Abrir o aluguel');
      await wait(2900);
      await settle();
      expect(words('created-sheet')).toContain('Abrir o aluguel');
      expect(words('created-sheet')).toContain('Joana retira o TST');
      expect(rentals.create).toHaveBeenCalledTimes(1);
    });

    it.each([[0, 'offline-sheet'], [500, 'blocked-sheet'], [422, 'blocked-sheet']])(
      'erro %s: a cena some sem certo e sem sucesso, e o aviso é o de hoje',
      async (status, sheet) => {
        const server = new Subject<never>();
        answer = () => server;
        await open(true);
        await createIt();
        await wait(900);
        server.error(new HttpErrorResponse({ status }));
        await settle();
        expect(find('sending-scene')).toBeNull();
        expect(checks()).toBe(0);
        expect(find(sheet)).not.toBeNull();
        expect(find('created-sheet')).toBeNull();
        expect(document.body.textContent).not.toContain('Aluguel criado');
      },
    );

    it('com a chave desligada a cena não existe', async () => {
      answer = () => NEVER;
      await open(false);
      await createIt();
      expect(find('sending-scene')).toBeNull();
      expect(find('confirm-sheet')).not.toBeNull();
    });
  });
});
