import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import type {
  FineLookupPricing,
  FineLookupPricingChange,
  FineLookupPricingPreview,
  FineLookupPricingRequest,
} from '../../../types/admin-fines-pricing.types';
import type { AdminCapabilityCode } from '../../../types/admin-roles.types';
import { AdminFinesPricing, PREVIEW_DEBOUNCE_MS } from './admin-fines-pricing';
import { FinesPricingService } from './fines-pricing.service';
import { balance, change, preview, pricing } from './fines-pricing.testing';

const flat = (el: Element | null): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

interface Setup {
  codes?: AdminCapabilityCode[];
  pricing?: () => Observable<FineLookupPricing>;
  history?: () => Observable<FineLookupPricingChange[]>;
  preview?: (body: FineLookupPricingRequest) => Observable<FineLookupPricingPreview>;
  save?: (body: FineLookupPricingRequest) => Observable<FineLookupPricing>;
}

function setup(opts: Setup = {}) {
  const granted = new Set(opts.codes ?? ['ver', 'custo.gerir']);
  const service = {
    pricing: vi.fn(opts.pricing ?? (() => of(pricing()))),
    history: vi.fn(opts.history ?? (() => of([change()]))),
    preview: vi.fn(opts.preview ?? (() => of(preview()))),
    save: vi.fn(
      opts.save ??
        (() =>
          of(
            pricing({
              scheduled: {
                ...pricing(),
                effectiveFrom: '2027-01-01',
                marginCents: 120,
                unitCents: 556,
              },
            }),
          )),
    ),
    balance: vi.fn(() => of(balance())),
    topUp: vi.fn(() => of(balance())),
    previewTopUp: vi.fn(() => of({ balanceBeforeCents: 8_640, balanceAfterCents: 58_640 })),
  };
  const notify = { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [AdminFinesPricing],
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      { provide: FinesPricingService, useValue: service },
      { provide: NotificationService, useValue: notify },
      {
        provide: ApiErrorService,
        useValue: { claim: vi.fn(), messageFor: (_e: unknown, f?: string) => f ?? 'erro' },
      },
      {
        provide: AdminCapabilitiesService,
        useValue: { can: (c: AdminCapabilityCode) => granted.has(c), ensureLoaded: () => of(null) },
      },
    ],
  });
  const fixture = TestBed.createComponent(AdminFinesPricing);
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const type = (selector: string, value: string): void => {
    const input = host.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    TestBed.tick();
  };
  return { fixture, host, service, notify, type };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.querySelectorAll('app-fines-pricing-confirm-sheet').forEach((n) => n.remove());
});

describe('AdminFinesPricing — dados da API', () => {
  it('mostra fontes, margem, preço em vigor e histórico; sem linha "sem Radar"', () => {
    const { host } = setup();
    expect(host.querySelector<HTMLInputElement>('[data-source="RENAINF"]')!.value).toBe('2,10');
    expect(host.querySelector<HTMLInputElement>('[data-source="ESTADUAL"]')!.value).toBe('1,90');
    expect(host.querySelector<HTMLInputElement>('[data-source="RADAR"]')!.value).toBe('0,36');
    expect(host.querySelector<HTMLInputElement>('[data-margin-input]')!.value).toBe('1,00');
    expect(flat(host.querySelector('[data-unit-price]'))).toContain('R$ 5,36');
    expect(flat(host.querySelector('[data-sources]'))).toContain('Detran do estado da placa');
    const row = flat(host.querySelector('[data-history-row]'));
    expect(row).toContain('Margem');
    expect(row).toContain('Lorran · 16/12, 14:02');
    expect(row).toContain('R$ 0,80 → R$ 1,00');
    expect(host.textContent).not.toMatch(/sem Radar/i);
    expect(host.querySelector('[data-dd-balance]')).not.toBeNull();
  });

  it('o preço agendado aparece como "Agendado para dd/mm" e vira a base dos campos', () => {
    const scheduled = {
      ...pricing(),
      effectiveFrom: '2027-01-01',
      marginCents: 120,
      unitCents: 556,
    };
    const { host } = setup({ pricing: () => of(pricing({ scheduled })) });
    expect(flat(host.querySelector('[data-unit-price]'))).toContain(
      'Agendado para 01/01/2027: R$ 5,56 por consulta · as locadoras serão avisadas com 30 dias',
    );
    expect(host.querySelector<HTMLInputElement>('[data-margin-input]')!.value).toBe('1,20');
    expect(flat(host.querySelector('[data-sources-title]'))).toBe('Valendo a partir de 01/01');
    expect(flat(host.querySelector('[data-margin-hint]'))).toContain('a partir de 01/01');
  });

  it('sem agendamento o bloco se chama "Fontes"', () => {
    const { host } = setup();
    expect(flat(host.querySelector('[data-sources-title]'))).toBe('Fontes');
  });

  it('sem mudança não pede prévia e o salvar fica desligado', () => {
    vi.useFakeTimers();
    const { host, service } = setup();
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS * 2);
    expect(service.preview).not.toHaveBeenCalled();
    expect(host.querySelector<HTMLButtonElement>('[data-save="bar"]')!.disabled).toBe(true);
  });
});

describe('AdminFinesPricing — prévia do servidor', () => {
  it('espera a digitação parar e manda o texto lido pelo parser (centavos inteiros)', () => {
    vi.useFakeTimers();
    const { host, service, fixture, type } = setup();
    type('[data-margin-input]', '1,1');
    type('[data-margin-input]', '1,20');
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS - 1);
    expect(service.preview).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(service.preview).toHaveBeenCalledTimes(1);
    expect(service.preview.mock.calls[0][0]).toEqual({
      marginCents: 120,
      sources: [
        { code: 'RENAINF', costCents: 210, enabled: true },
        { code: 'ESTADUAL', costCents: 190, enabled: true },
        { code: 'RADAR', costCents: 36, enabled: true },
      ],
    });
    fixture.detectChanges();
    expect(flat(host.querySelector('[data-preview-unit]'))).toBe('R$ 5,56');
    expect(flat(host.querySelector('[data-preview]'))).toContain(
      'Exemplo: 10 carros, busca semanal',
    );
    expect(flat(host.querySelector('[data-preview-monthly]'))).toBe('R$ 222,40 por mês');
    expect(flat(host.querySelector('[data-preview]'))).toContain('R$ 214,40 por mês');
    expect(flat(host.querySelector('[data-preview-from]'))).toBe('01/02/2027');
    expect(flat(host.querySelector('[data-preview-notice]'))).toBe(
      'As locadoras serão avisadas com 30 dias.',
    );
  });

  it('custo das fontes: o do servidor; com prévia, o proposto pelo servidor', () => {
    vi.useFakeTimers();
    const { host, fixture, type } = setup({
      preview: () =>
        of(preview(556, { proposed: { ...preview().proposed, sourcesCostCents: 456 } })),
    });
    expect(flat(host.querySelector('[data-sources-cost-value]'))).toBe('R$ 4,36');
    type('[data-source="RENAINF"]', '2,30');
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(flat(host.querySelector('[data-sources-cost-value]'))).toBe('R$ 4,56');
  });

  it('resposta velha é descartada: só a prévia do último rascunho aparece', () => {
    vi.useFakeTimers();
    const first = new Subject<FineLookupPricingPreview>();
    const second = new Subject<FineLookupPricingPreview>();
    const replies = [first, second];
    const { host, fixture, type } = setup({ preview: () => replies.shift()!.asObservable() });

    type('[data-margin-input]', '1,20');
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    // Rascunho mudou antes da resposta: a resposta do 1,20 não vale mais.
    type('[data-margin-input]', '1,50');
    first.next(preview(556));
    fixture.detectChanges();
    expect(host.querySelector('[data-preview]')).toBeNull();

    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    first.next(preview(556));
    second.next(preview(586));
    fixture.detectChanges();
    expect(flat(host.querySelector('[data-preview-unit]'))).toBe('R$ 5,86');
  });

  it('erro na prévia mostra "Prévia indisponível" e o salvar continua ligado', () => {
    vi.useFakeTimers();
    const { host, fixture, type } = setup({ preview: () => throwError(() => new Error('x')) });
    type('[data-margin-input]', '1,20');
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(flat(host.querySelector('[data-preview-failed]'))).toContain('Prévia indisponível');
    expect(host.querySelector('[data-preview]')).toBeNull();
    expect(host.querySelector<HTMLButtonElement>('[data-save="bar"]')!.disabled).toBe(false);
  });

  it('campo inválido não pede prévia', () => {
    vi.useFakeTimers();
    const { service, host, type } = setup();
    type('[data-source="RADAR"]', '0.36.1');
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    expect(service.preview).not.toHaveBeenCalled();
    expect(host.querySelector('[data-source="RADAR"]')!.getAttribute('aria-invalid')).toBe('true');
  });
});

describe('AdminFinesPricing — salvar', () => {
  it('confirma na folha, salva uma vez, mostra toast e recarrega o histórico', () => {
    vi.useFakeTimers();
    const saving = new Subject<FineLookupPricing>();
    const { host, service, notify, fixture, type } = setup({ save: () => saving.asObservable() });
    type('[data-margin-input]', '1,20');
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    fixture.detectChanges();

    host.querySelector<HTMLButtonElement>('[data-save="bar"]')!.click();
    fixture.detectChanges();
    const body = flat(document.querySelector('[data-confirm-body]'));
    expect(body).toContain(
      'vale a partir de 01/02/2027; as locadoras serão avisadas com 30 dias. O que já foi cobrado não muda.',
    );
    expect(body).toContain('R$ 5,56 por consulta');
    expect(body).toContain('R$ 1,00 → R$ 1,20');
    expect(body).toContain('R$ 5,36 → R$ 5,56');

    const confirm = document.querySelector<HTMLButtonElement>('[data-confirm-save]')!;
    confirm.click();
    fixture.detectChanges();
    expect(confirm.disabled).toBe(true);
    expect(host.querySelector<HTMLButtonElement>('[data-save="bar"]')!.disabled).toBe(true);
    confirm.click();
    host.querySelector<HTMLButtonElement>('[data-save="bar"]')!.click();
    expect(service.save).toHaveBeenCalledTimes(1);

    saving.next(
      pricing({
        scheduled: { ...pricing(), effectiveFrom: '2027-01-01', marginCents: 120, unitCents: 556 },
      }),
    );
    fixture.detectChanges();
    expect(notify.success).toHaveBeenCalledWith(
      'Preços salvos. Valem a partir de 01/01/2027; as locadoras serão avisadas com 30 dias.',
    );
    expect(service.history).toHaveBeenCalledTimes(2);
    expect(document.querySelector('[data-confirm-body]')).toBeNull();
    expect(flat(host.querySelector('[data-unit-price]'))).toContain('Agendado para 01/01');
  });

  it('erro ao salvar mantém a folha e avisa', () => {
    vi.useFakeTimers();
    const { host, notify, fixture, type } = setup({ save: () => throwError(() => new Error('x')) });
    type('[data-margin-input]', '1,20');
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    host.querySelector<HTMLButtonElement>('[data-save="bar"]')!.click();
    fixture.detectChanges();
    document.querySelector<HTMLButtonElement>('[data-confirm-save]')!.click();
    fixture.detectChanges();
    expect(notify.error).toHaveBeenCalled();
    expect(document.querySelector('[data-confirm-body]')).not.toBeNull();
  });
});

describe('AdminFinesPricing — sem custo.gerir', () => {
  it('só lê: campos somente leitura, sem salvar, sem registrar recarga', () => {
    vi.useFakeTimers();
    const { host, service, type } = setup({ codes: ['ver'] });
    expect(host.querySelector('[data-read-only]')).not.toBeNull();
    expect(host.querySelector('[data-save]')).toBeNull();
    expect(host.querySelector('[data-dd-topup]')).toBeNull();
    expect(host.querySelector<HTMLInputElement>('[data-margin-input]')!.readOnly).toBe(true);
    type('[data-margin-input]', '9,99');
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    expect(service.preview).not.toHaveBeenCalled();
  });
});

describe('AdminFinesPricing — estados', () => {
  it('carregando mostra o esqueleto', () => {
    const { host } = setup({ pricing: () => new Subject<FineLookupPricing>() });
    expect(host.querySelector('[data-pricing-loading]')).not.toBeNull();
    expect(host.querySelector('[data-sources]')).toBeNull();
  });

  it('erro mostra a mensagem e "Tentar de novo" recarrega', () => {
    let calls = 0;
    const { host, service, fixture } = setup({
      pricing: () => (calls++ === 0 ? throwError(() => new Error('x')) : of(pricing())),
    });
    expect(flat(host.querySelector('[data-pricing-error]'))).toContain(
      'Não deu para carregar os preços',
    );
    host.querySelector<HTMLButtonElement>('[data-pricing-retry]')!.click();
    fixture.detectChanges();
    expect(service.pricing).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[data-sources]')).not.toBeNull();
  });

  it('histórico vazio explica o que vai aparecer', () => {
    const { host } = setup({ history: () => of([]) });
    expect(flat(host.querySelector('[data-history-empty]'))).toContain(
      'Nenhuma mudança de preço ainda',
    );
  });
});
