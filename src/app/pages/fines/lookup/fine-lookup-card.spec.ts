import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FineLookupCard } from './fine-lookup-card';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { NotificationService } from '../../../services/notification.service';
import { SessionService } from '../../../services/session.service';
import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { lookupSettings } from './fine-lookup.testing';

/** FEAT-0597 — cartão "Consulta automática" da página Multas (canvas 1, 4 e 6). */
describe('FineLookupCard', () => {
  let role: string | null;
  let get: () => Observable<FineLookupSettings>;
  let update: ReturnType<typeof vi.fn<(body: unknown) => void>>;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    role = 'OWNER';
    get = () => of(lookupSettings());
    update = vi.fn();
    TestBed.configureTestingModule({
      imports: [FineLookupCard],
      providers: [
        provideNoopAnimations(),
        { provide: FineLookupSettingsService, useValue: { get: () => get(), update: (body: unknown) => update(body) } },
        { provide: SessionService, useValue: { getCompanyRoleFromToken: () => role } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(FineLookupCard);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('ligada: chip "Ligada", frequência e a frase do sistema nacional, sem teto nem sigla (FEAT-0626)', () => {
    const el = render();
    expect(el.querySelector('[data-lookup-state]')?.textContent).toContain('Ligada');
    expect(el.querySelector('[data-lookup-frequency]')?.textContent).toContain('Mensal, incluso no plano');
    expect(el.querySelector('[data-lookup-cap]')).toBeNull();
    expect(el.textContent).not.toMatch(/[Tt]eto|avulsa|SERPRO/);
    expect(el.textContent).toContain(
      'Multas do sistema nacional. Multa de prefeitura pode demorar alguns dias.',
    );
  });

  it('desligada na plataforma (APP_FINES_LOOKUP_ENABLED): o cartão não aparece para ninguém', () => {
    get = () => of(lookupSettings({ lookupEnabled: false }));
    expect(render().querySelector('[data-fine-lookup-card]')).toBeNull();
    role = 'MANAGER';
    expect(render().querySelector('[data-fine-lookup-card]')).toBeNull();
    expect(update).not.toHaveBeenCalled();
  });

  it('paga escolhida sem extra disponível: diz que vale o mensal e qual foi a escolha', () => {
    get = () =>
      of(lookupSettings({ frequency: 'WEEKLY', effectiveFrequency: 'MONTHLY', paidFrequenciesAvailable: false }));
    const text = render().querySelector('[data-lookup-frequency]')?.textContent ?? '';
    expect(text).toContain('Mensal, incluso no plano');
    expect(text).toContain('Semanal escolhida');
  });

  it('dono: Frequência é um botão que abre a folha', () => {
    const fixture = TestBed.createComponent(FineLookupCard);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const row = el.querySelector<HTMLButtonElement>('button[data-lookup-frequency]');
    expect(row).not.toBeNull();
    row!.click();
    fixture.detectChanges();
    expect(el.querySelector('app-fine-lookup-sheet')).not.toBeNull();
  });

  it('gerente: lê, sem botão nem folha', () => {
    role = 'MANAGER';
    const el = render();
    expect(el.querySelector('button[data-lookup-frequency]')).toBeNull();
    expect(el.querySelector('div[data-lookup-frequency]')).not.toBeNull();
  });

  it('leitura que falha esconde o cartão (a lista segue)', () => {
    get = () => throwError(() => new Error('500'));
    expect(render().querySelector('[data-fine-lookup-card]')).toBeNull();
  });
});
