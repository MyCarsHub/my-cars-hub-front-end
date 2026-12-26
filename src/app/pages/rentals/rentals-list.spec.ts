import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { everyTestAsOwner } from '../../services/staff-access.testing';

import { RentalsList } from './rentals-list';
import { RentalService } from './rental.service';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import { NotificationService } from '../../services/notification.service';
import type { RentalListItemDto } from '../../types/rental.types';

/**
 * Cobre a coluna de ações padronizada (menu de 3 pontos) da listagem de aluguéis:
 *  - Editar / Iniciar / Cancelar / Excluir presentes no menu, iguais em mobile e desktop;
 *  - "Excluir" só chama o service depois da confirmação no diálogo;
 *  - erro do servidor mantém o aluguel na lista e mostra a mensagem inline.
 *
 * O menu antigo era um popover `absolute` recortado pelo `overflow-hidden` do
 * `app-page-card`; `<app-actions-menu>` renderiza `fixed` e resolve isso.
 */
everyTestAsOwner();

describe('RentalsList — menu de ações', () => {
  const rental: RentalListItemDto = {
    id: 'r-1',
    vehicleId: 'v-1',
    driverId: 'd-1',
    startDate: '2026-01-01',
    endDate: '2026-01-10',
    totalAmount: 1000,
    caucaoAmount: 0,
    status: 'RESERVED',
    billingFrequency: 'DAILY',
    automaticCharge: false,
  };

  let items: ReturnType<typeof signal<RentalListItemDto[]>>;
  let removeSpy: ReturnType<typeof vi.fn>;
  let cancelSpy: ReturnType<typeof vi.fn>;
  let pushSpy: ReturnType<typeof vi.fn>;

  function configure(): void {
    items = signal<RentalListItemDto[]>([rental]);
    removeSpy = vi.fn().mockReturnValue(of(void 0));
    cancelSpy = vi.fn().mockReturnValue(of(void 0));
    pushSpy = vi.fn();

    TestBed.configureTestingModule({
      imports: [RentalsList],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: RentalService,
          useValue: {
            items,
            loading: signal(false),
            error: signal<string | null>(null),
            page: signal(0),
            size: signal(20),
            total: signal(1),
            list: vi.fn().mockReturnValue(of({ content: [rental], totalElements: 1 })),
            remove: removeSpy,
            activate: vi.fn().mockReturnValue(of(void 0)),
            cancel: cancelSpy,
          },
        },
        {
          provide: VehiclesService,
          useValue: { list: vi.fn().mockReturnValue(of({ content: [], totalElements: 0 })) },
        },
        {
          provide: DriverService,
          useValue: { list: vi.fn().mockReturnValue(of({ content: [], totalElements: 0 })) },
        },
        { provide: NotificationService, useValue: { push: pushSpy, success: vi.fn() } },
      ],
    });
  }

  /** Abre o menu de ações do escopo informado e devolve seus itens já renderizados. */
  function openMenuItems(
    fixture: { nativeElement: unknown; detectChanges: () => void },
    scope: 'mobile' | 'desktop',
  ): HTMLElement[] {
    const host = fixture.nativeElement as HTMLElement;
    const containers = Array.from(host.querySelectorAll('app-actions-menu'));
    // Os cards mobile vêm antes da tabela desktop no template.
    const container = scope === 'mobile' ? containers[0] : containers[containers.length - 1];
    container.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')?.click();
    fixture.detectChanges();
    return Array.from(container.querySelectorAll<HTMLElement>('[role="menuitem"]'));
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    configure();
  });

  it.each(['mobile', 'desktop'] as const)(
    'expõe Editar, Iniciar aluguel, Cancelar e Excluir no menu (%s)',
    (scope) => {
      const fixture = TestBed.createComponent(RentalsList);
      fixture.detectChanges();

      const labels = openMenuItems(fixture, scope).map((el) => el.textContent?.trim());

      expect(labels).toContain('Editar');
      expect(labels).toContain('Iniciar aluguel');
      expect(labels).toContain('Cancelar');
      expect(labels).toContain('Excluir');
    },
  );

  it('o painel do menu é fixed (não é recortado pelo overflow do page-card)', () => {
    const fixture = TestBed.createComponent(RentalsList);
    fixture.detectChanges();

    openMenuItems(fixture, 'mobile');
    const panel = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[role="menu"]');

    expect(panel).not.toBeNull();
    expect(panel?.className).toContain('fixed');
  });

  /**
   * Teste de integração da tela que originou o relato. A trava da regra em si
   * vive em `actions-menu.spec.ts` — aqui só garantimos que ESTA listagem entrega
   * os itens no formato que o painel consegue empilhar.
   *
   * Regressão real: no desktop, um aluguel RESERVED (4 ações — o máximo) mostrava
   * só "Editar" e "Iniciar aluguel"; "Cancelar" e "Excluir" ficavam fora da vista,
   * lado a lado, atrás de uma barra de rolagem horizontal.
   */
  it.each(['mobile', 'desktop'] as const)(
    'entrega os itens como filhos diretos do painel que empilha (%s)',
    (scope) => {
      const fixture = TestBed.createComponent(RentalsList);
      fixture.detectChanges();

      const items = openMenuItems(fixture, scope);
      const panel = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
        '[role="menu"]',
      );

      expect(items.length).toBeGreaterThan(1);
      expect(panel?.classList.contains('flex-col')).toBe(true);
      for (const item of items) {
        // A blockificação do container de coluna só alcança filhos DIRETOS.
        expect(
          item.parentElement,
          `"${item.textContent?.trim()}" (${scope}) está aninhado e escaparia do empilhamento`,
        ).toBe(panel);
      }
    },
  );

  it('"Excluir" abre a confirmação e NÃO chama o service antes de confirmar', () => {
    const fixture = TestBed.createComponent(RentalsList);
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      pendingRental: () => RentalListItemDto | null;
      pendingAction: () => string | null;
      confirmDialog: () => void;
    };

    openMenuItems(fixture, 'mobile')
      .find((el) => el.textContent?.trim() === 'Excluir')
      ?.click();
    fixture.detectChanges();

    expect(component.pendingAction()).toBe('delete');
    expect(component.pendingRental()?.id).toBe('r-1');
    expect(removeSpy).not.toHaveBeenCalled();

    component.confirmDialog();
    expect(removeSpy).toHaveBeenCalledWith('r-1', false);
  });

  it('opt-in de vencidas nasce desmarcado e viaja em excluir/cancelar quando marcado', () => {
    const fixture = TestBed.createComponent(RentalsList);
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      askAction: (a: 'delete' | 'cancel', r: RentalListItemDto, ev: Event) => void;
      onRemoveOverdueChange: (checked: boolean) => void;
      removeOverdueCharges: () => boolean;
      confirmDialog: () => void;
    };

    // Excluir com o opt-in marcado → query param true (segundo argumento).
    component.askAction('delete', rental, new Event('click'));
    expect(component.removeOverdueCharges()).toBe(false);
    component.onRemoveOverdueChange(true);
    component.confirmDialog();
    expect(removeSpy).toHaveBeenCalledWith('r-1', true);

    // Reabrir outra ação sempre reseta o opt-in — apagar dívida é irreversível.
    component.askAction('cancel', rental, new Event('click'));
    expect(component.removeOverdueCharges()).toBe(false);
    component.confirmDialog();
    expect(cancelSpy).toHaveBeenCalledWith('r-1', { removeOverdueCharges: false });
  });

  /** Token com o claim `impersonation` e SEM `role`, como o backend emite no "Ver como". */
  function signInAsSupport(): void {
    const payload = {
      impersonation: true,
      mode: 'EDIT',
      exp: Math.floor(Date.now() / 1000) + 3600,
    };
    const b64 = btoa(JSON.stringify(payload))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    sessionStorage.setItem('token', `header.${b64}.signature`);
  }

  function signInAsOwner(): void {
    const payload = { role: 'OWNER', exp: Math.floor(Date.now() / 1000) + 3600 };
    const b64 = btoa(JSON.stringify(payload))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    sessionStorage.setItem('token', `header.${b64}.signature`);
  }

  function dialogCheckboxes(host: HTMLElement): HTMLInputElement[] {
    return Array.from(
      host.querySelectorAll<HTMLInputElement>('[role="dialog"] input[type="checkbox"]'),
    );
  }

  describe('cobrança vencida é prova na sessão de suporte (OVERDUE_CHARGE_IS_PROOF)', () => {
    afterEach(() => sessionStorage.clear());

    it.each(['cancel', 'delete'] as const)(
      'dono: %s oferece "apagar também as vencidas" e envia true quando marcado',
      (action) => {
        signInAsOwner();
        const fixture = TestBed.createComponent(RentalsList);
        fixture.detectChanges();
        const component = fixture.componentInstance as unknown as {
          askAction: (a: 'delete' | 'cancel', r: RentalListItemDto, ev: Event) => void;
          onRemoveOverdueChange: (checked: boolean) => void;
          confirmDialog: () => void;
        };

        component.askAction(action, rental, new Event('click'));
        fixture.detectChanges();
        const host = fixture.nativeElement as HTMLElement;
        expect(dialogCheckboxes(host).length).toBe(1);
        expect(host.querySelector('[role="dialog"]')?.textContent).toContain(
          'Apagar também as cobranças vencidas',
        );

        component.onRemoveOverdueChange(true);
        component.confirmDialog();
        if (action === 'delete') {
          expect(removeSpy).toHaveBeenCalledWith('r-1', true);
        } else {
          expect(cancelSpy).toHaveBeenCalledWith('r-1', { removeOverdueCharges: true });
        }
      },
    );

    it.each(['cancel', 'delete'] as const)(
      'suporte (claim impersonation, sem role): %s não oferece o opt-in e envia sempre false',
      (action) => {
        signInAsSupport();
        const fixture = TestBed.createComponent(RentalsList);
        fixture.detectChanges();
        const component = fixture.componentInstance as unknown as {
          askAction: (a: 'delete' | 'cancel', r: RentalListItemDto, ev: Event) => void;
          onRemoveOverdueChange: (checked: boolean) => void;
          confirmDialog: () => void;
        };

        component.askAction(action, rental, new Event('click'));
        fixture.detectChanges();
        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('[role="dialog"]')).not.toBeNull();
        expect(dialogCheckboxes(host)).toEqual([]);
        expect(host.querySelector('[role="dialog"]')?.textContent).not.toContain('Apagar também');

        // Mesmo que algo marque o sinal, o pedido não leva a remoção da vencida.
        component.onRemoveOverdueChange(true);
        component.confirmDialog();
        if (action === 'delete') {
          expect(removeSpy).toHaveBeenCalledWith('r-1', false);
        } else {
          expect(cancelSpy).toHaveBeenCalledWith('r-1', { removeOverdueCharges: false });
        }
      },
    );

    it('suporte: 409 OVERDUE_CHARGE_IS_PROOF mostra o texto do servidor, sem ação extra', () => {
      signInAsSupport();
      cancelSpy.mockReturnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: {
                code: 'OVERDUE_CHARGE_IS_PROOF',
                message: 'Modo edição: cobrança vencida é prova da dívida. Vencidas: parcela 1.',
              },
            }),
        ),
      );
      const fixture = TestBed.createComponent(RentalsList);
      fixture.detectChanges();
      const component = fixture.componentInstance as unknown as {
        askAction: (a: 'cancel', r: RentalListItemDto, ev: Event) => void;
        confirmDialog: () => void;
      };

      component.askAction('cancel', rental, new Event('click'));
      component.confirmDialog();
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const banner = Array.from(host.querySelectorAll('app-alert-banner')).find((b) =>
        b.textContent?.includes('Vencidas: parcela 1.'),
      );
      expect(banner).toBeDefined();
      expect(banner?.querySelectorAll('button').length).toBe(0);
      expect(host.querySelector('[role="dialog"]')).toBeNull();
      expect(cancelSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('erro do servidor mantém o aluguel na lista e mostra a mensagem inline', () => {
    removeSpy.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { message: 'Aluguel possui cobranças em aberto.' },
          }),
      ),
    );

    const fixture = TestBed.createComponent(RentalsList);
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      askAction: (a: 'delete', r: RentalListItemDto, ev: Event) => void;
      confirmDialog: () => void;
    };

    component.askAction('delete', rental, new Event('click'));
    component.confirmDialog();
    fixture.detectChanges();

    expect(items()).toHaveLength(1);

    const banners = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('app-alert-banner'),
    );
    expect(banners.some((b) => b.textContent?.includes('Aluguel possui cobranças em aberto.'))).toBe(
      true,
    );
  });
});

/**
 * Visibilidade da integração Asaas na listagem. O dado já vem da API
 * (`RentalListItemDto.automaticCharge`) — nenhum endpoint novo envolvido.
 * O badge aparece duas vezes por aluguel (card mobile + célula "Cobrança" do
 * desktop), ambos renderizados no mesmo DOM.
 */
describe('RentalsList — badge de integração Asaas', () => {
  function configureWith(automaticCharge: boolean): void {
    const rental: RentalListItemDto = {
      id: 'r-1',
      vehicleId: 'v-1',
      driverId: 'd-1',
      startDate: '2026-01-01',
      endDate: '2026-01-10',
      totalAmount: 1000,
      caucaoAmount: 0,
      status: 'RESERVED',
      billingFrequency: 'DAILY',
      automaticCharge,
    };

    TestBed.configureTestingModule({
      imports: [RentalsList],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: RentalService,
          useValue: {
            items: signal<RentalListItemDto[]>([rental]),
            loading: signal(false),
            error: signal<string | null>(null),
            page: signal(0),
            size: signal(20),
            total: signal(1),
            list: vi.fn().mockReturnValue(of({ content: [rental], totalElements: 1 })),
            remove: vi.fn().mockReturnValue(of(void 0)),
            activate: vi.fn().mockReturnValue(of(void 0)),
            cancel: vi.fn().mockReturnValue(of(void 0)),
          },
        },
        {
          provide: VehiclesService,
          useValue: { list: vi.fn().mockReturnValue(of({ content: [], totalElements: 0 })) },
        },
        {
          provide: DriverService,
          useValue: { list: vi.fn().mockReturnValue(of({ content: [], totalElements: 0 })) },
        },
        { provide: NotificationService, useValue: { push: vi.fn(), success: vi.fn() } },
      ],
    });
  }

  function asaasBadges(host: HTMLElement): Element[] {
    return Array.from(host.querySelectorAll('[aria-label="Cobrança automática via Asaas"]'));
  }

  beforeEach(() => TestBed.resetTestingModule());

  it('mostra o badge Asaas (mobile + desktop) quando automaticCharge=true', () => {
    configureWith(true);
    const fixture = TestBed.createComponent(RentalsList);
    fixture.detectChanges();

    const badges = asaasBadges(fixture.nativeElement as HTMLElement);
    expect(badges).toHaveLength(2);
    expect(badges[0].textContent?.trim()).toBe('Asaas');
  });

  it('não mostra o badge Asaas quando automaticCharge=false', () => {
    configureWith(false);
    const fixture = TestBed.createComponent(RentalsList);
    fixture.detectChanges();

    expect(asaasBadges(fixture.nativeElement as HTMLElement)).toHaveLength(0);
  });
});

/**
 * O MOTORISTA enxerga os proprios alugueis e nada da frota. `/v1/vehicles` e
 * `/v1/drivers` sao 403 para ele, entao a tela nao os chama — placa, modelo e nome
 * vem na propria linha — e nao oferece o que e do dono.
 */
describe('RentalsList — motorista', () => {
  const row: RentalListItemDto = {
    id: 'r-1',
    vehicleId: 'v-1',
    driverId: 'd-1',
    startDate: '2026-01-01',
    endDate: '2026-01-10',
    totalAmount: 1000,
    caucaoAmount: 0,
    status: 'RESERVED',
    billingFrequency: 'DAILY',
    automaticCharge: false,
    vehiclePlate: 'ABC1D23',
    vehicleBrand: 'Fiat',
    vehicleModel: 'Argo',
    driverName: 'Fulano de Tal',
  };

  let vehiclesList: ReturnType<typeof vi.fn>;
  let driversList: ReturnType<typeof vi.fn>;

  function signInAs(role: string): void {
    const payload = { role, exp: Math.floor(Date.now() / 1000) + 3600 };
    const b64 = btoa(JSON.stringify(payload))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    sessionStorage.setItem('token', `header.${b64}.signature`);
  }

  function render(role: string, item: RentalListItemDto = row) {
    TestBed.resetTestingModule();
    sessionStorage.clear();
    signInAs(role);
    vehiclesList = vi.fn().mockReturnValue(of({ content: [], page: 0, size: 20, total: 0 }));
    driversList = vi.fn().mockReturnValue(of({ content: [], page: 0, size: 20, total: 0 }));

    TestBed.configureTestingModule({
      imports: [RentalsList],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: RentalService,
          useValue: {
            items: signal<RentalListItemDto[]>([item]),
            loading: signal(false),
            error: signal<string | null>(null),
            page: signal(0),
            size: signal(20),
            total: signal(1),
            list: vi.fn().mockReturnValue(of({ content: [item], page: 0, size: 20, total: 1 })),
          },
        },
        { provide: VehiclesService, useValue: { list: vehiclesList } },
        { provide: DriverService, useValue: { list: driversList } },
        { provide: NotificationService, useValue: { push: vi.fn(), success: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(RentalsList);
    fixture.detectChanges();
    return fixture;
  }

  const body = (fixture: ReturnType<typeof render>) =>
    ((fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');

  it('NAO chama /v1/vehicles nem /v1/drivers', () => {
    render('DRIVER');

    expect(vehiclesList).not.toHaveBeenCalled();
    expect(driversList).not.toHaveBeenCalled();
  });

  it('mostra placa, modelo e motorista da PROPRIA linha, sem cadastro carregado', () => {
    const text = body(render('DRIVER'));

    expect(text).toContain('ABC-1D23');
    expect(text).toContain('Fiat Argo');
    expect(text).toContain('Fulano de Tal');
  });

  it('nao oferece o que e do dono: novo aluguel, menu de acoes, filtro de frota', () => {
    const fixture = render('DRIVER');
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('a[href="/alugueis/novo"]')).toBeNull();
    expect(host.querySelector('app-actions-menu')).toBeNull();
    // Os filtros de veiculo e motorista sao `<select>`; sem cadastro nao ha o que escolher.
    expect(host.querySelectorAll('select').length).toBe(0);
    // CONTROLE POSITIVO: as linhas existem — sao as acoes que sumiram.
    expect(body(fixture)).toContain('ABC-1D23');
  });

  it('o dono continua chamando os cadastros e vendo as acoes', () => {
    const fixture = render('OWNER');
    const host = fixture.nativeElement as HTMLElement;

    expect(vehiclesList).toHaveBeenCalledTimes(1);
    expect(driversList).toHaveBeenCalledTimes(1);
    expect(host.querySelector('a[href="/alugueis/novo"]')).not.toBeNull();
    expect(host.querySelector('app-actions-menu')).not.toBeNull();
    expect(host.querySelectorAll('select').length).toBe(2);
  });

  it('resposta sem os campos novos degrada para "—", nunca "undefined"', () => {
    const bare: RentalListItemDto = { ...row };
    delete bare.vehiclePlate;
    delete bare.vehicleBrand;
    delete bare.vehicleModel;
    delete bare.driverName;
    const text = body(render('DRIVER', bare));

    expect(text).not.toContain('undefined');
    expect(text).toContain('—');
  });
});
