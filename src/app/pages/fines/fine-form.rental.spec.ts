import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FineForm } from './fine-form';
import { FinesService } from '../../services/fines.service';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import { NotificationService } from '../../services/notification.service';
import { ApiErrorService } from '../../services/api-error.service';
import { Fine, FineRentalSuggestion, FineRentalSummary } from '../../types/fine.types';

/**
 * FEAT-0596 — o formulário liga a multa ao aluguel: pergunta quem estava com o carro na
 * data, pré-seleciona aluguel e motorista (editáveis), deixa escolher no AMBIGUOUS e, na
 * edição, mantém o vínculo gravado até o usuário mudar.
 */
const RENTAL_A: FineRentalSummary = {
  id: 'rent-a',
  driverId: 'drv-a',
  status: 'ACTIVE',
  startDate: '2026-11-28',
  endDate: '2026-12-12',
};
const RENTAL_B: FineRentalSummary = {
  id: 'rent-b',
  driverId: 'drv-b',
  status: 'COMPLETED',
  startDate: '2026-11-20',
  endDate: '2026-12-02',
};

const DRIVERS = [
  { id: 'drv-a', name: 'carlos souza' },
  { id: 'drv-b', name: 'ana lima' },
];

const SINGLE: FineRentalSuggestion = {
  match: 'SINGLE',
  rentalId: 'rent-a',
  driverId: 'drv-a',
  candidates: [RENTAL_A],
};
const AMBIGUOUS: FineRentalSuggestion = {
  match: 'AMBIGUOUS',
  rentalId: null,
  driverId: null,
  candidates: [RENTAL_A, RENTAL_B],
};

const SAVED: Fine = {
  id: 'fine-1',
  createdDate: '2026-12-02T08:00:00',
  modifyDate: null,
  companyId: 'cmp-1',
  vehicleId: 'veh-1',
  driverId: 'drv-a',
  infractionCode: null,
  description: 'Excesso de velocidade até 20%',
  infractionDate: '2026-12-02T14:37:00',
  location: 'Rod. Castello Branco, km 32',
  amountCents: 13_016,
  points: 4,
  severity: 'MEDIA',
  dueDate: null,
  status: 'PENDING',
  paidDate: null,
  notes: null,
  source: 'DIRECTD',
  autoNumber: 'S012345678',
  issuingAgency: 'DER-SP',
  externalStatus: 'Em aberto',
  lastSyncedAt: '2026-12-17T06:10:00',
  rentalId: 'rent-a',
  rental: RENTAL_A,
};

/** Debounce do pedido de sugestão (250 ms) + folga. */
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 320));

interface FormApi {
  form: {
    patchValue: (v: unknown) => void;
    controls: Record<string, { value: string; setValue: (v: string) => void; markAsDirty: () => void }>;
  };
  submit: () => void;
}

describe('FineForm — aluguel e motorista ligados (FEAT-0596)', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<FineForm>>;
  let create: ReturnType<typeof vi.fn>;
  let update: ReturnType<typeof vi.fn>;
  let rentalSuggestion: ReturnType<typeof vi.fn>;

  async function setup(routeId: string | null, suggestion: FineRentalSuggestion): Promise<void> {
    TestBed.resetTestingModule();
    create = vi.fn().mockReturnValue(of({ id: 'fine-nova' }));
    update = vi.fn().mockReturnValue(of({ id: 'fine-1' }));
    rentalSuggestion = vi.fn().mockReturnValue(of(suggestion));
    const page = (content: unknown[]) => of({ content, total: content.length, page: 0, size: 500 });
    await TestBed.configureTestingModule({
      imports: [FineForm],
      providers: [
        provideRouter([]),
        ApiErrorService,
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => routeId } } } },
        {
          provide: FinesService,
          useValue: { getOne: vi.fn().mockReturnValue(of(SAVED)), create, update, rentalSuggestion },
        },
        { provide: VehiclesService, useValue: { list: vi.fn().mockReturnValue(page([])) } },
        { provide: DriverService, useValue: { list: vi.fn().mockReturnValue(page(DRIVERS)) } },
        {
          provide: NotificationService,
          useValue: { error: vi.fn(), warning: vi.fn(), info: vi.fn(), success: vi.fn() },
        },
      ],
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(FineForm);
    fixture.detectChanges();
  }

  const api = (): FormApi => fixture.componentInstance as unknown as FormApi;
  const rentalSelect = (): HTMLSelectElement =>
    fixture.nativeElement.querySelector('[data-fine-rental]') as HTMLSelectElement;
  const text = (): string => (fixture.nativeElement as HTMLElement).textContent ?? '';

  function fillRequired(): void {
    api().form.patchValue({
      vehicleId: 'veh-1',
      description: 'Excesso de velocidade',
      infractionDate: '2026-12-02T14:37',
      amountReais: '130,16',
    });
  }

  afterEach(() => TestBed.resetTestingModule());

  it('cadastro: carro + hora pedem a sugestão e pré-selecionam aluguel e motorista', async () => {
    await setup(null, SINGLE);
    fillRequired();
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();

    expect(rentalSuggestion).toHaveBeenCalledWith('veh-1', '2026-12-02T14:37:00');
    expect(api().form.controls['rentalId'].value).toBe('rent-a');
    expect(api().form.controls['driverId'].value).toBe('drv-a');
    expect(text()).toContain('Sugerido: o aluguel com o carro na data da infração');
    expect(text()).toContain('Sugerido pelo aluguel com o carro na data');
    // Com UM aluguel no instante o servidor liga de qualquer jeito: não oferece "Sem aluguel".
    expect(Array.from(rentalSelect().options).map((o) => o.value)).toEqual(['rent-a']);

    api().submit();
    expect(create.mock.calls[0][0]).toMatchObject({ rentalId: 'rent-a', driverId: 'drv-a' });
  });

  it('motorista escolhido à mão não é trocado pela sugestão', async () => {
    await setup(null, SINGLE);
    api().form.controls['driverId'].setValue('drv-b');
    api().form.controls['driverId'].markAsDirty();
    fillRequired();
    fixture.detectChanges();
    await settle();

    expect(api().form.controls['rentalId'].value).toBe('rent-a');
    expect(api().form.controls['driverId'].value).toBe('drv-b');
  });

  it('AMBIGUOUS: não escolhe sozinho, lista os candidatos e o motorista segue a escolha', async () => {
    await setup(null, AMBIGUOUS);
    fillRequired();
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();

    expect(api().form.controls['rentalId'].value).toBe('');
    expect(text()).toContain('Mais de um aluguel com o carro nessa data. Escolha qual.');
    const select = rentalSelect();
    expect(Array.from(select.options).map((o) => o.value)).toEqual(['', 'rent-a', 'rent-b']);
    expect(select.options[2].textContent).toContain('Aluguel de 20/11 a 02/12 · Ana Lima');

    select.value = 'rent-b';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(api().form.controls['rentalId'].value).toBe('rent-b');
    expect(api().form.controls['driverId'].value).toBe('drv-b');
    api().submit();
    expect(create.mock.calls[0][0]).toMatchObject({ rentalId: 'rent-b', driverId: 'drv-b' });
  });

  it('edição: mantém o aluguel gravado e mostra a origem só leitura', async () => {
    await setup('fine-1', AMBIGUOUS);
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();

    expect(api().form.controls['rentalId'].value).toBe('rent-a');
    const origin = fixture.nativeElement.querySelector('[data-fine-origin-card]') as HTMLElement;
    expect(origin.textContent).toContain('Consulta automática');
    expect(origin.textContent).toContain('S012345678');
    expect(origin.textContent).toContain('DER-SP');
    // Campos do provedor não viram input: não há campo editável para eles.
    expect(origin.querySelector('input, select, textarea')).toBeNull();

    api().submit();
    const payload = update.mock.calls[0][1];
    expect(payload.rentalId).toBe('rent-a');
    expect(payload.unlinkRental).toBeUndefined();
  });

  it('edição: "Sem aluguel" desfaz o vínculo com unlinkRental, sem mandar rentalId', async () => {
    await setup('fine-1', AMBIGUOUS);
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();

    const select = rentalSelect();
    select.value = '';
    select.dispatchEvent(new Event('change'));
    api().submit();

    const payload = update.mock.calls[0][1];
    expect(payload.unlinkRental).toBe(true);
    expect('rentalId' in payload).toBe(false);
  });
});
