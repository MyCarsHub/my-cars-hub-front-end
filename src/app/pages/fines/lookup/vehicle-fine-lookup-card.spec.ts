import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VehicleFineLookupCard } from './vehicle-fine-lookup-card';
import { ApiErrorService } from '../../../services/api-error.service';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { SessionService } from '../../../services/session.service';
import type {
  FineLookupVehicleStatus,
  FineManualLookupResult,
} from '../../../types/fine-lookup.types';
import { lookupRun, lookupUsage, vehicleStatus } from './fine-lookup.testing';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

/** FEAT-0617 + FEAT-0625 — "Busca deste carro" e o "Buscar agora" (canvas Fase 2, 11 a 13, 15). */
describe('VehicleFineLookupCard', () => {
  let role: string;
  let status: () => Observable<FineLookupVehicleStatus>;
  let statusCalls: number;
  let lookupNow: ReturnType<typeof vi.fn<(id: string) => Observable<FineManualLookupResult>>>;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    role = 'OWNER';
    status = () => of(vehicleStatus());
    statusCalls = 0;
    lookupNow = vi.fn();
    TestBed.configureTestingModule({
      imports: [VehicleFineLookupCard],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: FineLookupService,
          useValue: { vehicle: () => (statusCalls++, status()), usage: () => of(lookupUsage()), lookupNow: (id: string) => lookupNow(id) },
        },
        { provide: SessionService, useValue: { getCompanyRoleFromToken: () => role } },
        { provide: ApiErrorService, useValue: { claim: vi.fn(), messageFor: vi.fn() } },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  function render() {
    const fixture = TestBed.createComponent(VehicleFineLookupCard);
    fixture.componentRef.setInput('vehicleId', 'v-1');
    fixture.componentRef.setInput('plate', 'RTA2C81');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const openNow = () => {
      el.querySelector<HTMLButtonElement>('button[data-vehicle-lookup-now]')!.click();
      fixture.detectChanges();
    };
    const run = () => {
      el.querySelector<HTMLButtonElement>('[data-now-run]')!.click();
      fixture.detectChanges();
    };
    return { fixture, el, openNow, run };
  }

  function result(over: Partial<FineManualLookupResult['run']>, billed = true): FineManualLookupResult {
    return {
      run: lookupRun({ trigger: 'MANUAL', date: '2026-12-14', ...over }),
      billed,
      priceCents: billed ? 390 : 0,
      replayed: false,
      vehicleManualLookups: 3,
      vehicleManualLimit: 5,
      manualSpentCents: 1560,
      manualCapCents: 5000,
    };
  }

  it('"Busca deste carro": uma linha de resumo e o botão verde "Buscar agora · <preço>"; sem "2 de 5"', () => {
    const { el } = render();
    expect(el.querySelector('h2')?.textContent).toContain('Busca deste carro');
    expect(el.querySelector('[data-vehicle-lookup-last]')?.textContent?.trim()).toBe(
      'Última conferência: 02/12 · Nenhuma multa nova · Próxima: 02/01',
    );
    const now = el.querySelector('button[data-vehicle-lookup-now]');
    expect(now?.textContent?.trim()).toMatch(/^Buscar agora · R\$\s3,90 por veículo$/);
    expect(now?.getAttribute('aria-haspopup')).toBe('dialog');
    expect(now?.className).toContain('bg-emerald-700');
    expect(now?.className).toContain('min-h-[44px]');
    expect(el.querySelectorAll('button').length).toBe(1);
    expect(el.textContent).not.toMatch(/de 5|limite/);
  });

  it('ícone verde só quando pode buscar; neutro com bloqueio ou sem RENAVAM (como Vistorias)', () => {
    expect(render().el.querySelector('[data-lookup-icon]')?.className).toContain('emerald');
    status = () =>
      of(vehicleStatus({ canLookupNow: false, blockedReason: 'FINES_MANUAL_CAP_REACHED', limitReason: 'SPEND', limitAvailableOn: '2027-01-01' }));
    const blocked = render().el.querySelector('[data-lookup-icon]')?.className ?? '';
    expect(blocked).toContain('bg-surface-sunken');
    expect(blocked).not.toContain('emerald');
    status = () => of(vehicleStatus({ queryable: false, canLookupNow: false, blockedReason: 'FINES_VEHICLE_NOT_QUERYABLE' }));
    expect(render().el.querySelector('[data-lookup-icon]')?.className).not.toContain('emerald');
  });

  it('o preço do botão vem do servidor', () => {
    status = () => of(vehicleStatus({ priceCents: 590 }));
    expect(render().el.querySelector('button[data-vehicle-lookup-now]')?.textContent).toMatch(/R\$\s5,90/);
  });

  it('sem conferência nem próxima: "Ainda sem conferência"', () => {
    status = () => of(vehicleStatus({ lastRun: null }));
    const { el } = render();
    // Uso com próxima: "Ainda sem conferência · Próxima: 02/01".
    expect(el.querySelector('[data-vehicle-lookup-last]')?.textContent?.trim()).toBe('Ainda sem conferência · Próxima: 02/01');
  });

  it('confirmação com o preço e o gasto do mês (canvas 14/12: gasta do seu limite)', () => {
    const { el, openNow } = render();
    openNow();
    expect(el.textContent).toContain('Buscar multas do RTA2C81 agora?');
    expect(el.textContent).toContain('Multas do sistema nacional. Leva até 1 minuto.');
    expect(el.querySelector('[data-now-lead]')?.textContent?.replace(/\s+/g, ' ').trim()).toMatch(
      /^Esta busca custa R\$\s3,90 por veículo × 1 veículo = R\$\s3,90 e entra na sua próxima fatura\. Você ainda pode gastar R\$\s38,30 de R\$\s50,00 este mês\.$/,
    );
    expect(el.querySelector('[data-now-spent]')?.textContent).toMatch(/R\$\s11,70 de R\$\s50,00/);
    expect(el.textContent).toContain('Buscar agora em dezembro');
    expect(el.textContent).toContain('Só cobra se a busca responder.');
    expect(el.querySelector('[data-now-run]')?.textContent).toMatch(/Buscar · R\$\s3,90 por veículo/);
    // Canvas 15/12: confirmar a busca é verde, como o botão que a abriu.
    expect(el.querySelector('[data-now-run]')?.className).toContain('bg-emerald-700');
  });

  it('achou multa: "1 multa nova no RTA2C81", cobrado e "Ver na lista"; a lista relê', () => {
    lookupNow.mockReturnValue(of(result({ finesCreated: 1, finesFound: 1 })));
    const { fixture, el, openNow, run } = render();
    const searched = vi.fn();
    fixture.componentInstance.searched.subscribe(searched);
    openNow();
    run();
    expect(lookupNow).toHaveBeenCalledWith('v-1');
    expect(el.textContent).toContain('1 multa nova no RTA2C81');
    expect(el.textContent).toContain('Ela já entrou na lista do carro e nas pendências.');
    expect(el.querySelector('[data-now-billed]')?.textContent).toMatch(/Cobrado.*R\$\s3,90/s);
    expect(el.querySelector('[data-now-close]')?.textContent).toContain('Ver na lista');
    expect(searched).toHaveBeenCalled();
  });

  it('nada novo: "Nenhuma multa nova" com o dia de hoje, cobrado', () => {
    lookupNow.mockReturnValue(of(result({ outcome: 'NOT_FOUND' })));
    const { el, openNow, run } = render();
    openNow();
    run();
    expect(el.textContent).toContain('Nenhuma multa nova no RTA2C81');
    expect(el.textContent).toContain('O sistema nacional não tem multa nova deste carro até hoje, 14/12.');
  });

  it('sem resposta: "Não cobrado" e "Tentar de novo" volta à confirmação', () => {
    lookupNow.mockReturnValue(of(result({ outcome: 'FAILED' }, false)));
    const { fixture, el, openNow, run } = render();
    openNow();
    run();
    expect(el.textContent).toContain('A busca não respondeu');
    expect(el.querySelector('[data-now-not-billed]')?.textContent).toContain('Não cobrado');
    expect(el.querySelector('[data-now-billed]')).toBeNull();
    el.querySelector<HTMLButtonElement>('[data-now-retry]')!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Buscar multas do RTA2C81 agora?');
  });

  it('demorando: "A resposta está demorando" e avisa no sino', () => {
    lookupNow.mockReturnValue(of(result({ outcome: 'PENDING' }, false)));
    const { el, openNow, run } = render();
    openNow();
    run();
    expect(el.textContent).toContain('A resposta está demorando');
    expect(el.textContent).toContain('avisamos no sino');
  });

  it('limite do carro (GET): uma frase só, com o dia em que volta', () => {
    status = () =>
      of(vehicleStatus({ canLookupNow: false, blockedReason: 'FINES_MANUAL_VEHICLE_LIMIT', limitReason: 'VEHICLE', limitAvailableOn: '2027-01-01' }));
    const { el } = render();
    expect(el.querySelector('[data-vehicle-lookup-blocked]')?.textContent?.trim()).toBe(
      'Você chegou ao limite deste mês para este carro. Volta em 01/01.',
    );
    expect(el.querySelector('button[data-vehicle-lookup-now]')).toBeNull();
    expect(el.querySelector('[data-vehicle-lookup-change-cap]')).toBeNull();
  });

  it('limite de gasto, dono: a frase e "Mudar o limite" na página Multas, com o foco no limite', () => {
    status = () =>
      of(vehicleStatus({ canLookupNow: false, blockedReason: 'FINES_MANUAL_CAP_REACHED', limitReason: 'SPEND', limitAvailableOn: '2027-01-01' }));
    const { el } = render();
    expect(el.querySelector('[data-vehicle-lookup-blocked]')?.textContent?.trim()).toBe(
      'O limite de gasto de dezembro acabou. Volta em 01/01.',
    );
    const change = el.querySelector('[data-vehicle-lookup-change-cap]');
    expect(change?.getAttribute('href')).toBe('/multas?limite=avancado');
    expect(change?.className).toContain('min-h-[44px]');
    expect(el.querySelector('button[data-vehicle-lookup-now]')).toBeNull();
  });

  it('limite de gasto, gerente: só o dono muda o limite', () => {
    role = 'MANAGER';
    status = () =>
      of(vehicleStatus({ canLookupNow: false, blockedReason: 'FINES_MANUAL_CAP_REACHED', limitReason: 'SPEND', limitAvailableOn: '2027-01-01' }));
    const { el } = render();
    expect(el.querySelector('[data-vehicle-lookup-blocked]')?.textContent?.trim()).toBe(
      'O limite de gasto de dezembro acabou. Volta em 01/01. Só o dono da conta pode mudar o limite.',
    );
    expect(el.querySelector('[data-vehicle-lookup-change-cap]')).toBeNull();
  });

  it('400 de limite com motivo e data no corpo (FEAT-0641): a folha mostra o limite; o card guarda a frase', () => {
    lookupNow.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { message: 'x', code: 'FINES_MANUAL_VEHICLE_LIMIT', limitReason: 'VEHICLE', limitAvailableOn: '2027-01-01' },
          }),
      ),
    );
    const { fixture, el, openNow, run } = render();
    openNow();
    status = () => of(vehicleStatus());
    run();
    vi.advanceTimersByTime(400);
    fixture.detectChanges();
    // A folha fica aberta no estado de limite (antes fechava).
    expect(el.querySelector('app-fine-lookup-now-sheet')).not.toBeNull();
    expect(el.textContent).toContain('O limite deste carro acabou');
    expect(el.querySelector('[data-now-limit-chip]')?.textContent).toContain('Limite atingido');
    expect(el.querySelector('[data-now-limit]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Você chegou ao limite deste mês para este carro. O limite volta em 01/01.',
    );
    expect(el.querySelector('[data-now-raise]')).toBeNull();
    expect(el.querySelector<HTMLButtonElement>('[data-now-run]')?.disabled).toBe(true);
    expect(el.querySelector('[data-vehicle-lookup-blocked]')?.textContent?.trim()).toBe(
      'Você chegou ao limite deste mês para este carro. Volta em 01/01.',
    );
  });

  it('limite de gasto na folha, dono: "Aumentar o limite" leva à página Multas com o foco no limite', () => {
    lookupNow.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'x', code: 'FINES_MANUAL_CAP_REACHED' } })),
    );
    const { fixture, el, openNow, run } = render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    openNow();
    run();
    expect(el.textContent).toContain('O limite do Buscar agora acabou');
    el.querySelector<HTMLButtonElement>('[data-now-raise]')!.click();
    vi.advanceTimersByTime(400);
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledWith(['/multas'], { queryParams: { limite: 'avancado' } });
  });

  it('400 de limite sem FEAT-0641: o código diz o motivo, sem inventar a data', () => {
    lookupNow.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'x', code: 'FINES_MANUAL_CAP_REACHED' } })),
    );
    const { fixture, el, openNow, run } = render();
    openNow();
    status = () => of(vehicleStatus());
    run();
    vi.advanceTimersByTime(400);
    fixture.detectChanges();
    expect(el.querySelector('[data-vehicle-lookup-blocked]')?.textContent?.trim()).toBe(
      'O limite de gasto de dezembro acabou.',
    );
  });

  it('carro sem RENAVAM (FEAT-0625): não é conferido, a linha leva à edição', () => {
    status = () => of(vehicleStatus({ queryable: false, canLookupNow: false, blockedReason: 'FINES_VEHICLE_NOT_QUERYABLE' }));
    const { el } = render();
    const link = el.querySelector('[data-vehicle-lookup-renavam]');
    expect(link?.textContent?.trim()).toBe('Completar o cadastro');
    expect(link?.getAttribute('href')).toBe('/veiculos/v-1/editar');
    expect(el.querySelector('[data-vehicle-lookup-now]')?.textContent).toContain('Este carro não é conferido: falta o RENAVAM.');
    expect(el.querySelector('[data-vehicle-lookup-now]')?.textContent).toContain('fica disponível depois de cadastrar o RENAVAM');
    expect(el.querySelector('button[data-vehicle-lookup-now]')).toBeNull();
  });

  it('busca desligada na plataforma ou leitura que falha: sem cartão', () => {
    status = () => of(vehicleStatus({ canLookupNow: false, blockedReason: 'FINES_LOOKUP_DISABLED' }));
    expect(render().el.querySelector('[data-vehicle-lookup-card]')).toBeNull();
    status = () => throwError(() => new Error('500'));
    expect(render().el.querySelector('[data-vehicle-lookup-card]')).toBeNull();
  });

  describe('revisão a frio', () => {
    it('gerente também busca, dentro do limite', () => {
      role = 'MANAGER';
      lookupNow.mockReturnValue(of(result({ outcome: 'NOT_FOUND' })));
      const { el, openNow, run } = render();
      openNow();
      run();
      expect(lookupNow).toHaveBeenCalledTimes(1);
      expect(el.textContent).toContain('Nenhuma multa nova no RTA2C81');
    });

    it('dois toques rápidos em "Buscar por": um POST só; botão desligado e folha ocupada', () => {
      const pending = new Subject<FineManualLookupResult>();
      lookupNow.mockReturnValue(pending.asObservable());
      const { fixture, el, openNow } = render();
      openNow();
      const button = el.querySelector<HTMLButtonElement>('[data-now-run]')!;
      button.click();
      button.click();
      fixture.detectChanges();
      expect(lookupNow).toHaveBeenCalledTimes(1);
      expect(el.textContent).toContain('Buscando multas do RTA2C81…');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      vi.advanceTimersByTime(400);
      fixture.detectChanges();
      expect(el.querySelector('app-fine-lookup-now-sheet')).not.toBeNull();
    });

    it('billed=false (pedido repetido): "Não cobrado", nunca "Cobrado"', () => {
      lookupNow.mockReturnValue(of({ ...result({ outcome: 'NOT_FOUND' }), billed: false, replayed: true, priceCents: 0 }));
      const { el, openNow, run } = render();
      openNow();
      run();
      expect(el.textContent).toContain('Nenhuma multa nova no RTA2C81');
      expect(el.querySelector('[data-now-not-billed]')?.textContent).toContain('Não cobrado');
      expect(el.querySelector('[data-now-billed]')).toBeNull();
      expect(el.textContent).not.toMatch(/Cobrado|R\$\s0,00/);
    });

    it('achou multa mas billed=false: "Não cobrado", sem preço', () => {
      lookupNow.mockReturnValue(of({ ...result({ finesCreated: 1 }), billed: false, priceCents: 0 }));
      const { el, openNow, run } = render();
      openNow();
      run();
      expect(el.textContent).toContain('1 multa nova no RTA2C81');
      expect(el.querySelector('[data-now-billed]')).toBeNull();
      expect(el.querySelector('[data-now-not-billed]')).not.toBeNull();
    });

    it('fechar com a busca em voo: o resultado ainda relê o card e a lista', () => {
      const pending = new Subject<FineManualLookupResult>();
      lookupNow.mockReturnValue(pending.asObservable());
      const { fixture, el, openNow, run } = render();
      const searched = vi.fn();
      fixture.componentInstance.searched.subscribe(searched);
      openNow();
      run();
      el.querySelector<HTMLButtonElement>('[data-now-close-running]')!.click();
      vi.advanceTimersByTime(400);
      fixture.detectChanges();
      expect(el.querySelector('app-fine-lookup-now-sheet')).toBeNull();
      const before = statusCalls;
      pending.next(result({ finesCreated: 1 }));
      pending.complete();
      fixture.detectChanges();
      expect(searched).toHaveBeenCalledTimes(1);
      expect(statusCalls).toBe(before + 1);
    });
  });

  it('trocar de carro: a frase de limite do carro A não aparece no carro B', () => {
    lookupNow.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { message: 'x', code: 'FINES_MANUAL_VEHICLE_LIMIT', limitReason: 'VEHICLE', limitAvailableOn: '2027-01-01' },
          }),
      ),
    );
    const { fixture, el, openNow, run } = render();
    openNow();
    status = () => of(vehicleStatus());
    run();
    vi.advanceTimersByTime(400);
    fixture.detectChanges();
    expect(el.querySelector('[data-vehicle-lookup-blocked]')).not.toBeNull();

    fixture.componentRef.setInput('vehicleId', 'v-2');
    fixture.componentRef.setInput('plate', 'ABC1D23');
    fixture.detectChanges();
    expect(el.querySelector('[data-vehicle-lookup-blocked]')).toBeNull();
    expect(el.querySelector('button[data-vehicle-lookup-now]')).not.toBeNull();
  });

  it('trocar de carro com a folha aberta: a folha do carro A fecha', () => {
    const { fixture, el, openNow } = render();
    openNow();
    expect(el.querySelector('app-fine-lookup-now-sheet')).not.toBeNull();
    fixture.componentRef.setInput('vehicleId', 'v-2');
    fixture.componentRef.setInput('plate', 'ABC1D23');
    fixture.detectChanges();
    expect(el.querySelector('app-fine-lookup-now-sheet')).toBeNull();
  });
});
