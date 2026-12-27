import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiErrorService } from '../../services/api-error.service';
import { AuthService } from '../../services/auth.service';
import { CepService } from '../../services/cep.service';
import { signInDriver } from '../../services/own-space.testing';
import { SessionService } from '../../services/session.service';
import { DriverPlanService } from '../../services/driver-plan.service';
import { DriverProfileService } from '../../services/driver-profile.service';
import { OwnCarService } from '../../services/own-car.service';
import { NotificationService } from '../../services/notification.service';
import { DriverProfileData } from '../../types/driver-ledger.types';
import type { DriverPlan } from '../../types/driver-plan.types';
import type { OwnCar } from '../../types/own-car.types';
import { OWN_CAR } from '../driver-owner/car/own-car.testing';
import { ACTIVE_PLAN, driverPlan } from '../driver-owner/plan/plan.testing';
import { DriverProfile } from './driver-profile';
import { PHONES, UNFIT_PHONES, acceptsPaste, typePhone } from '../../utils/phone-cases.testing';

const profile = (over: Partial<DriverProfileData> = {}): DriverProfileData => ({
  driverId: 'd-1',
  name: 'Carlos Souza',
  status: 'WORKING',
  registrationStatus: 'COMPLETE',
  documentType: 'CPF',
  documentMasked: '***.456.789-**',
  email: 'carlos@example.com',
  phone: '11987654321',
  licenseCategory: 'B',
  licenseExpiry: '2029-05-01',
  address: {
    street: 'Rua das Flores',
    number: '120',
    complement: null,
    district: 'Centro',
    cep: '01001000',
    city: 'São Paulo',
    uf: 'SP',
  },
  companyId: 'c-1',
  companyName: 'Locadora Alfa',
  activeRental: null,
  ...over,
});

describe('DriverProfile', () => {
  let fixture: ComponentFixture<DriverProfile>;
  let get: ReturnType<typeof vi.fn>;
  let update: ReturnType<typeof vi.fn>;
  let logout: ReturnType<typeof vi.fn>;
  let lookup: ReturnType<typeof vi.fn>;
  let router: Router;
  let car: ReturnType<typeof vi.fn<() => Observable<OwnCar | null>>>;
  let plan: ReturnType<typeof vi.fn<() => Observable<DriverPlan>>>;
  let notifications: NotificationService;

  const root = () => fixture.nativeElement as HTMLElement;
  const text = () => (root().textContent ?? '').replace(/\s+/g, ' ');
  const q = <T extends HTMLElement>(sel: string) => root().querySelector<T>(sel);
  const field = (id: string) => q<HTMLInputElement>(`#${id}`)!;

  function type(id: string, value: string, inputType = 'insertText'): void {
    const el = field(id);
    el.value = value;
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType, data: value }));
    fixture.detectChanges();
  }

  /** Phone and address are edited in the sheet, opened by either row. */
  function edit(row = '[data-edit-phone]'): void {
    q<HTMLButtonElement>(row)!.click();
    fixture.detectChanges();
  }

  function save(): void {
    q<HTMLFormElement>('[data-edit-form]')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  function build(
    loader: () => Observable<DriverProfileData> = () => of(profile()),
    own: { car?: OwnCar | null; plan?: DriverPlan; fails?: boolean } = {},
  ): void {
    const failure = () => throwError(() => new HttpErrorResponse({ status: 500 }));
    car = vi.fn(() => (own.fails ? failure() : of(own.car === undefined ? OWN_CAR : own.car)));
    plan = vi.fn(() => (own.fails ? failure() : of(own.plan ?? driverPlan())));
    get = vi.fn(loader);
    update = vi.fn((payload) => of(profile({ phone: payload.phone })));
    logout = vi.fn();
    lookup = vi.fn(() => of(null));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        ApiErrorService,
        { provide: DriverProfileService, useValue: { get, update } },
        { provide: AuthService, useValue: { logout } },
        { provide: OwnCarService, useValue: { get: car } },
        { provide: DriverPlanService, useValue: { get: plan } },
        { provide: CepService, useValue: { lookup } },
      ],
    });
    router = TestBed.inject(Router);
    notifications = TestBed.inject(NotificationService);
    fixture = TestBed.createComponent(DriverProfile);
    fixture.detectChanges();
  }

  describe('leitura', () => {
    beforeEach(() => build());
    afterEach(() => TestBed.inject(SessionService).clear());

    it('mostra quem é, com o CPF MASCARADO como o servidor mandou', () => {
      expect(q('[data-name]')!.textContent).toContain('Carlos Souza');
      expect(q('[data-document]')!.textContent?.trim()).toBe('***.456.789-**');
      expect(text()).toContain('carlos@example.com');
      expect(text()).toContain('Categoria B · válida até 01/05/2029');
    });

    it('nunca mostra um CPF inteiro, mesmo que o servidor o mandasse', () => {
      TestBed.resetTestingModule();
      build(() => of(profile({ documentMasked: '***.***.***-01' })));
      expect(text()).not.toMatch(/\d{3}\.\d{3}\.\d{3}-\d{2}/);
    });

    it('nome, e-mail e CPF são só leitura: não há campo para eles', () => {
      expect(q('#driver-name')).toBeNull();
      expect(q('input[type="email"]')).toBeNull();
      expect(text()).toContain('cadastrados pela locadora');
    });

    it('mostra a locadora e o papel de motorista', () => {
      expect(q('[data-company]')!.textContent).toContain('Locadora Alfa');
      expect(text()).toContain('Motorista');
    });

    it('no espaço próprio, nada fala de locadora', () => {
      signInDriver(TestBed.inject(SessionService), { kind: 'PERSONAL' });
      TestBed.resetTestingModule();
      build(() => of(profile({ companyName: 'Carlos Souza' })));
      expect(text()).not.toMatch(/locadora/i);
      expect(q('[data-profile-hero]')!.textContent).toContain('Motorista, carro próprio');
      edit();
      expect(text()).not.toMatch(/locadora/i);
    });

    it('com locadora, o carro próprio e o plano nem são lidos', () => {
      expect(car).not.toHaveBeenCalled();
      expect(plan).not.toHaveBeenCalled();
      expect(q('[data-own-car], [data-own-plan]')).toBeNull();
    });

    it('o cartão laranja da pessoa é o mesmo do perfil da locadora', () => {
      const hero = q('[data-profile-hero]')!;
      expect(hero.tagName).toBe('APP-PAINTED-CARD');
      expect(hero.textContent).toContain('CS');
      expect(hero.querySelector('h2')!.textContent).toContain('Carlos Souza');
      expect(hero.textContent).toContain('Motorista · Locadora Alfa');
    });

    it('telefone e endereço aparecem como linhas, e nenhum campo antes de editar', () => {
      expect(q('[data-edit-phone]')!.textContent).toContain('(11) 98765-4321');
      expect(q('[data-edit-address]')!.textContent).toContain('Rua das Flores, 120');
      expect(root().querySelector('form input')).toBeNull();
    });

    it.each([
      ['2029-05-01', 'Em dia'],
      ['2020-05-01', 'Vencida'],
    ])('CNH até %s: %s', (licenseExpiry, label) => {
      TestBed.resetTestingModule();
      build(() => of(profile({ licenseExpiry })));
      expect(q('[data-license]')!.textContent).toContain(label);
    });

    it('não tem plano, assinatura, cobrança nem tour', () => {
      const t = text().toLowerCase();
      for (const word of ['assinatura', 'plano', 'cobrança', 'billing', 'tour', 'empresas vinculadas']) {
        expect(t, `apareceu "${word}" no perfil do motorista`).not.toContain(word);
      }
    });

    // Decisão do dono: nada de card vazio. Sem aluguel, o cartão do aluguel não é desenhado.
    it('sem aluguel ativo, o cartão do aluguel não aparece', () => {
      expect(q('[data-active-rental]')).toBeNull();
      expect(text()).not.toContain('Aluguel ativo');
      expect(text()).not.toContain('Ver aluguel');
    });
  });

  describe('aluguel ativo', () => {
    it('mostra a placa e leva ao aluguel', () => {
      build(() =>
        of(
          profile({
            activeRental: {
              rentalId: 'r-5',
              vehicleId: 'v-1',
              plate: 'ABC1D23',
              brand: 'Fiat',
              model: 'Argo',
              startDate: '2026-09-01',
              endDate: null,
            },
          }),
        ),
      );

      const card = q('[data-active-rental]')!;
      expect(card.textContent).toContain('ABC-1D23');
      expect(card.textContent).toContain('Fiat Argo');
      expect(card.textContent).toContain('desde 01/09/2026');
      expect(card.querySelector('a')!.getAttribute('href')).toBe('/alugueis/r-5');
      expect(q('[data-days-with-car]')!.textContent).toMatch(/\d+\s*dias? com o carro/);
    });
  });

  describe('carro próprio', () => {
    const own = (over: Parameters<typeof build>[1] = {}) => {
      signInDriver(TestBed.inject(SessionService), { kind: 'PERSONAL' });
      TestBed.resetTestingModule();
      build(undefined, over);
    };
    afterEach(() => TestBed.inject(SessionService).clear());

    it('mostra o carro e o plano, e cada um abre a sua página', () => {
      own({ plan: ACTIVE_PLAN });
      const row = q<HTMLAnchorElement>('[data-own-car]')!;
      expect(row.getAttribute('href')).toBe('/meu-carro');
      expect(row.textContent).toContain('Volkswagen Polo');
      expect(row.textContent).toContain('TST-5M55');
      const plans = q<HTMLAnchorElement>('[data-own-plan]')!;
      expect(plans.getAttribute('href')).toBe('/meu-plano');
      expect(plans.textContent).toContain('Ativo');
    });

    it('sem carro cadastrado, a linha leva ao cadastro', () => {
      own({ car: null });
      expect(q('[data-own-car]')!.getAttribute('href')).toBe('/meu-carro/novo');
    });

    it('leitura que falhou não vira "sem carro" nem "sem plano": as linhas continuam abrindo', () => {
      own({ fails: true });
      expect(q('[data-own-car]')!.getAttribute('href')).toBe('/meu-carro');
      expect(q('[data-own-car]')!.textContent).not.toContain('Cadastr');
      expect(q('[data-own-plan]')!.getAttribute('href')).toBe('/meu-plano');
    });
  });

  describe('carga', () => {
    it('enquanto carrega mostra o skeleton da página, sem o formulário', () => {
      build(() => new Subject<DriverProfileData>());
      expect(q('[data-skeleton]')?.getAttribute('aria-busy')).toBe('true');
      expect(q('[data-edit-form]')).toBeNull();
    });

    it('se falhar, mostra o erro e tenta de novo pelo botão', () => {
      let calls = 0;
      build(() => {
        calls += 1;
        return calls === 1
          ? throwError(() => new HttpErrorResponse({ status: 500, error: { message: 'Indisponível.' } }))
          : of(profile());
      });

      expect(q('[data-load-error]')!.textContent).toContain('Indisponível.');
      q<HTMLButtonElement>('[data-load-error] button')!.click();
      fixture.detectChanges();

      expect(q('[data-load-error]')).toBeNull();
      expect(q('[data-name]')!.textContent).toContain('Carlos Souza');
    });
  });

  it.each([
    ['551132654321', '(11) 3265-4321', '1132654321'],
    ['5511984123377', '(11) 98412-3377', '11984123377'],
    ['55999999999', '(55) 99999-9999', '55999999999'],
  ])('telefone gravado %s abre como %s e, intocado, salva o mesmo número', (phone, shown, digits) => {
    build(() => of(profile({ phone })));
    edit();
    expect(field('driver-phone').value).toBe(shown);
    save();
    expect(update.mock.calls[0]?.[0].phone).toBe(digits);
  });

  describe('edição de telefone e endereço', () => {
    beforeEach(() => {
      build();
      edit();
    });

    it('abre preenchido: telefone com máscara, CEP com hífen', () => {
      expect(field('driver-phone').value).toBe('(11) 98765-4321');
      expect(field('driver-cep').value).toBe('01001-000');
      expect(field('driver-street').value).toBe('Rua das Flores');
      expect(field('driver-uf').value).toBe('SP');
    });

    it('os campos têm tamanho de leitura de celular (16px) e alvo de 48px', () => {
      for (const id of ['driver-phone', 'driver-cep', 'driver-street', 'driver-city'])
        expect(field(id).className, id).toContain('text-base');
      expect(field('driver-phone').className).toContain('min-h-12');
      expect(field('driver-phone').getAttribute('inputmode')).toBe('tel');
      expect(q<HTMLButtonElement>('button[type="submit"]')!.className).toContain('min-h-action');
    });

    it.each(PHONES)('telefone trocado por %s mostra %s e salva %s', (typed, shown, digits) => {
      expect(acceptsPaste(field('driver-phone'))).toBe(true);
      type('driver-phone', typed);
      expect(field('driver-phone').value).toBe(shown);
      save();
      expect(update.mock.calls[0]?.[0].phone).toBe(digits);
    });

    it('telefone digitado tecla a tecla com o 55 na frente', () => {
      type('driver-phone', '');
      typePhone(field('driver-phone'), '5511984123378');
      save();
      expect(update.mock.calls[0]?.[0].phone).toBe('11984123378');
    });

    it.each(UNFIT_PHONES)('telefone trocado por %s não salva', (typed) => {
      type('driver-phone', typed);
      save();
      expect(update).not.toHaveBeenCalled();
      expect(text()).toContain('Telefone com DDD');
    });

    it('salva mandando o telefone só com dígitos e o endereço completo', () => {
      type('driver-phone', '11912345678');
      type('driver-street', 'Avenida Nova');
      save();

      expect(update).toHaveBeenCalledTimes(1);
      expect(update).toHaveBeenCalledWith({
        phone: '11912345678',
        address: {
          street: 'Avenida Nova',
          number: '120',
          complement: null,
          district: 'Centro',
          cep: '01001-000',
          city: 'São Paulo',
          uf: 'SP',
        },
      });
      expect(notifications.notifications().map((n) => n.message)).toContain(
        'Seus dados foram atualizados.',
      );
      expect(q('[data-edit-form]')).toBeNull();
      expect(q('[data-edit-phone]')!.textContent).toContain('(11) 91234-5678');
    });

    it('a linha do endereço abre a mesma folha', () => {
      TestBed.resetTestingModule();
      build();
      edit('[data-edit-address]');
      expect(field('driver-street').value).toBe('Rua das Flores');
    });

    it('só telefone e endereço viajam: nunca nome, e-mail, CPF ou CNH', () => {
      save();

      const payload = update.mock.calls[0][0] as Record<string, unknown>;
      expect(Object.keys(payload).sort()).toEqual(['address', 'phone']);
    });

    it('telefone curto é recusado antes de ir ao servidor', () => {
      type('driver-phone', '1198765');
      save();

      expect(update).not.toHaveBeenCalled();
      expect(text()).toContain('Telefone com DDD, 10 ou 11 números.');
    });

    it('telefone vazio é recusado', () => {
      type('driver-phone', '');
      save();

      expect(update).not.toHaveBeenCalled();
      expect(text()).toContain('Informe o seu telefone.');
    });

    it('endereço pela metade é recusado e aponta o que falta', () => {
      type('driver-city', '');
      save();

      expect(update).not.toHaveBeenCalled();
      expect(text()).toContain('Informe a cidade.');
    });

    it('o CEP preenche rua, bairro, cidade e UF ao sair do campo', () => {
      lookup.mockReturnValue(
        of({ street: 'Praça da Sé', district: 'Sé', city: 'São Paulo', uf: 'SP' }),
      );
      type('driver-cep', '01001000');
      field('driver-cep').dispatchEvent(new Event('blur'));
      fixture.detectChanges();

      expect(lookup).toHaveBeenCalledWith('01001000');
      expect(field('driver-street').value).toBe('Praça da Sé');
      expect(field('driver-district').value).toBe('Sé');
    });

    it('erro do servidor aparece no formulário e não apaga o que foi digitado', () => {
      update.mockReturnValue(
        throwError(
          () => new HttpErrorResponse({ status: 400, error: { message: 'Telefone inválido.' } }),
        ),
      );
      type('driver-phone', '11912345678');
      save();

      expect(text()).toContain('Telefone inválido.');
      expect(field('driver-phone').value).toBe('(11) 91234-5678');
    });
  });

  describe('salvar sem resposta', () => {
    const lose = (status: number) =>
      update.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));

    it.each([0, 500, 504])('erro %i: não diz que não salvou, e lê o perfil de novo', (status) => {
      let reads = 0;
      build(() => of(profile(++reads === 1 ? {} : { phone: '11912345678' })));
      edit();
      lose(status);
      type('driver-phone', '11912345678');
      save();

      const alert = q('[data-edit-form] app-alert-banner')!.textContent!;
      expect(alert).toContain('não sabemos se a mudança foi salva');
      expect(alert).toContain('Confira');
      expect(text()).not.toContain('Não foi possível salvar');
      expect(get).toHaveBeenCalledTimes(2);
      expect(q('[data-edit-phone]')!.textContent).toContain('(11) 91234-5678');
      // O que ele digitou continua na folha.
      expect(field('driver-phone').value).toBe('(11) 91234-5678');
    });

    it('se a nova leitura também falha, a folha fica aberta e a página não mostra o dado antigo', () => {
      let reads = 0;
      build(() =>
        ++reads === 1 ? of(profile()) : throwError(() => new HttpErrorResponse({ status: 0 })),
      );
      edit();
      lose(0);
      type('driver-phone', '11912345678');
      save();

      expect(field('driver-phone').value).toBe('(11) 91234-5678');
      expect(q('[data-load-error]')).not.toBeNull();
      expect(q('[data-edit-phone]')).toBeNull();
    });

    it('uma recusa do servidor não lê o perfil de novo', () => {
      build();
      edit();
      lose(400);
      save();
      expect(get).toHaveBeenCalledTimes(1);
      expect(text()).not.toContain('não sabemos');
    });

    it.each(['resposta', 'erro'])('sair da tela com o salvar em curso: a %s que chega depois não quebra', (end) => {
      build();
      edit();
      const answer = new Subject<DriverProfileData>();
      update.mockReturnValue(answer);
      const success = vi.spyOn(notifications, 'success');
      save();
      fixture.destroy();
      expect(() =>
        end === 'erro' ? answer.error(new HttpErrorResponse({ status: 0 })) : answer.next(profile()),
      ).not.toThrow();
      expect(success).not.toHaveBeenCalled();
      expect(answer.observed).toBe(false);
      expect(get).toHaveBeenCalledTimes(1);
    });
  });

  it('o endereço aceita o mesmo tamanho que o servidor', () => {
    build();
    edit();
    const limit = (id: string) => field(id).maxLength;
    expect(['street', 'number', 'complement', 'district', 'city'].map((f) => limit(`driver-${f}`))).toEqual([
      180, 20, 120, 120, 120,
    ]);
  });

  describe('cadastro sem endereço (onboarding pendente)', () => {
    beforeEach(() => {
      build(() => of(profile({ address: null, registrationStatus: 'PENDING_ONBOARDING' })));
      expect(q('[data-edit-address]')!.textContent).toContain('Adicionar');
      edit();
    });

    it('trocar só o telefone não obriga a inventar endereço, e o endereço não viaja', () => {
      type('driver-phone', '11912345678');
      save();

      expect(update).toHaveBeenCalledWith({ phone: '11912345678' });
    });

    it('começar o endereço obriga a completá-lo', () => {
      type('driver-street', 'Rua Nova');
      save();

      expect(update).not.toHaveBeenCalled();
      expect(text()).toContain('Informe o CEP.');
      expect(text()).toContain('Informe o bairro.');
    });
  });

  describe('Sair e suporte', () => {
    beforeEach(() => build());

    it('Sair encerra a sessão e vai para o login sem deixar a tela no histórico', () => {
      const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

      q<HTMLButtonElement>('[data-logout]')!.click();

      expect(logout).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith('/login', { replaceUrl: true });
    });

    it('Sair fica no pé, igual ao do perfil da locadora', () => {
      const button = q<HTMLButtonElement>('[data-logout]')!;
      expect(button.textContent).toContain('Sair da conta');
      expect(button.className).toContain('min-h-action');
      expect(button.className).toContain('text-rose-600');
    });

    it('leva ao suporte', () => {
      expect(q<HTMLAnchorElement>('[data-support-link]')!.getAttribute('href')).toBe('/suporte');
    });
  });
});
