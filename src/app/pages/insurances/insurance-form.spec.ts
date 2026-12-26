import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, it, expect, afterEach, vi } from 'vitest';

import { InsuranceForm } from './insurance-form';
import { InsurancesService } from '../../services/insurances.service';
import { NotificationService } from '../../services/notification.service';
import { ApiErrorService } from '../../services/api-error.service';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

/**
 * FIX-0261 — o prêmio da apólice deixou de ser `input type="number"` e passou a
 * ser texto pt-BR com máscara de milhar.
 *
 * A tela de apólice é SÓ edição, então ela é o lugar natural para provar a
 * semeadura: 240.050 centavos têm de chegar ao campo já como "2.400,50", e o
 * PATCH tem de devolver exatamente os mesmos 240.050 — um campo que mostra
 * certo e envia outra coisa é pior que um campo feio.
 */
describe.each(LOOKS)('InsuranceForm — prêmio com máscara de milhar (FIX-0261) ($look)', ({ next }) => {
  let update: ReturnType<typeof vi.fn>;
  let fixture: ReturnType<typeof TestBed.createComponent<InsuranceForm>>;

  const POLICY = {
    id: 'ins-1',
    vehicleId: 'veh-1',
    insurer: 'Porto Seguro',
    policyNumber: 'AP-99887',
    coverageType: 'COMPREHENSIVE',
    premiumAmount: 240_050,
    deductibleAmount: 300_000,
    startDate: '2026-01-01',
    endDate: '2027-01-01',
    paymentMethod: 'CREDIT_CARD',
    notes: null,
    status: 'ACTIVE',
  };

  function api(): { submit: () => void } {
    return fixture.componentInstance as unknown as { submit: () => void };
  }

  function premiumInput(): HTMLInputElement {
    const input = fixture.nativeElement.querySelector(
      '#seguro-premium-amount',
    ) as HTMLInputElement | null;
    if (!input) throw new Error('campo de premio nao esta na tela');
    return input;
  }

  /** Tecla a tecla, como o teclado faz: `insertText` + caret no fim. */
  function type(input: HTMLInputElement, keys: string): string[] {
    const frames: string[] = [];
    for (const key of keys) {
      input.value = input.value + key;
      input.setSelectionRange(input.value.length, input.value.length);
      input.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: key }));
      fixture.detectChanges();
      frames.push(input.value);
    }
    return frames;
  }

  async function setup(policy: Record<string, unknown> = POLICY): Promise<void> {
    TestBed.resetTestingModule();
    update = vi.fn().mockReturnValue(of({ id: 'ins-1' }));

    await TestBed.configureTestingModule({
      imports: [InsuranceForm],
      providers: [
        ...lookProviders(next),
        provideRouter([]),
        ApiErrorService,
        {
          provide: InsurancesService,
          useValue: { getOne: vi.fn().mockReturnValue(of(policy)), update },
        },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => 'ins-1' } } },
        },
        {
          provide: NotificationService,
          useValue: { error: vi.fn(), warning: vi.fn(), info: vi.fn(), success: vi.fn() },
        },
      ],
    }).compileComponents();

    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(InsuranceForm);
    fixture.detectChanges();
  }

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('semeia a edicao ja formatada: 240.050 centavos viram "2.400,50" no campo', async () => {
    await setup();

    const input = premiumInput();
    expect(input.type).toBe('text');
    expect(input.inputMode).toBe('decimal');
    expect(input.value).toBe('2.400,50');
  });

  it('salvar sem tocar no campo devolve os MESMOS centavos ao PATCH', async () => {
    await setup();

    api().submit();
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][2]).toMatchObject({ premiumAmount: 240_050 });
  });

  it.each([
    [200_000, '2.000,00', 200_000],
    [0, '0,00', 0],
    [null, '', null],
  ])('franquia de %s centavos aparece como "%s" e volta igual ao salvar', async (saved, shown, sent) => {
    await setup({ ...POLICY, deductibleAmount: saved });
    const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('#seguro-deductible-amount')!;
    expect(input.value).toBe(shown);
    api().submit();
    expect(update.mock.calls[0][2]).toMatchObject({ deductibleAmount: sent });
  });

  it('digitacao incremental mostra o milhar e o PATCH leva os centavos novos', async () => {
    await setup();

    const input = premiumInput();
    input.value = '';
    input.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward' }));
    fixture.detectChanges();

    const frames = type(input, '31500');
    expect(frames).toEqual(['3', '31', '315', '3.150', '31.500']);
    type(input, ',25');
    expect(input.value).toBe('31.500,25');

    api().submit();
    expect(update.mock.calls[0][2]).toMatchObject({ premiumAmount: 3_150_025 });
  });

  it('a vigência gravada aparece e volta igual ao salvar; apagada, o aviso fica no campo dela', async () => {
    await setup();
    const el = fixture.nativeElement as HTMLElement;
    const start = () => el.querySelector('app-form-date')!;
    const shown = start().querySelector<HTMLInputElement>('input')?.value ?? start().textContent;
    expect(shown).toContain(next ? '01/01/2026' : '2026-01-01');
    api().submit();
    expect(update.mock.calls[0][2]).toMatchObject({
      startDate: '2026-01-01',
      endDate: '2027-01-01',
    });

    const { form } = fixture.componentInstance as unknown as {
      form: { get(name: string): { setValue(value: string): void } };
    };
    form.get('startDate').setValue('');
    update.mockClear();
    api().submit();
    fixture.detectChanges();
    expect(update).not.toHaveBeenCalled();
    expect(start().querySelector('[role="alert"]')?.textContent).toContain(
      'Informe o início da vigência.',
    );
  });

  it('o que falta inclui a franquia inválida e o fim antes do início, que também travam o salvar', async () => {
    await setup();
    const { form, missing } = fixture.componentInstance as unknown as {
      form: { patchValue(value: Record<string, unknown>): void };
      missing: () => string[];
    };
    expect(missing()).toEqual([]);
    form.patchValue({ deductibleAmount: '-1', endDate: '2025-12-31' });
    expect(missing()).toEqual(['franquia válida', 'fim da vigência depois do início']);
    api().submit();
    expect(update).not.toHaveBeenCalled();
  });
});
