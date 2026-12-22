import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { AdminAudit } from './admin-audit';
import { AdminAuditService } from '../admin-audit.service';
import { NotificationService } from '../../../services/notification.service';
import { ApiErrorService } from '../../../services/api-error.service';
import type { AdminAuditActor, AdminAuditLogItem } from '../../../types/admin-audit.types';
import { todayInBusinessTz } from '../../../utils/business-clock';

const ENTRY: AdminAuditLogItem = {
  id: 'aud-1',
  createdDate: '2026-08-04T13:45:12',
  actorUserId: 'usr-1',
  actorName: 'Lorran',
  actorEmail: 'lorran@mycarshub.app.br',
  action: 'COMPANY_STATUS_CHANGED',
  targetType: 'COMPANY',
  targetId: '11111111-2222-3333-4444-555566667777',
  payload: 'active: true -> false',
};

const ACTORS: AdminAuditActor[] = [
  { id: 'usr-1', name: 'Lorran', email: 'lorran@mycarshub.app.br' },
];

describe('AdminAudit', () => {
  let load: ReturnType<typeof vi.fn>;
  let loadActions: ReturnType<typeof vi.fn>;
  let loadActors: ReturnType<typeof vi.fn>;
  let notifyError: ReturnType<typeof vi.fn>;

  const items = signal<AdminAuditLogItem[]>([]);
  const total = signal(0);
  const actions = signal<string[]>([]);
  const actors = signal<AdminAuditActor[]>([]);

  function configure(): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AdminAudit],
      providers: [
        provideRouter([]),
        ApiErrorService,
        {
          provide: AdminAuditService,
          useValue: {
            items,
            total,
            page: signal(0),
            size: signal(20),
            loading: signal(false),
            actions,
            actors,
            load,
            loadActions,
            loadActors,
          },
        },
        {
          provide: NotificationService,
          useValue: {
            error: notifyError,
            success: vi.fn(),
            warning: vi.fn(),
            info: vi.fn(),
            push: vi.fn(),
          },
        },
      ],
    });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    items.set([]);
    total.set(0);
    actions.set([]);
    actors.set([]);
    load = vi.fn().mockReturnValue(of({ content: [], page: 0, size: 20, total: 0 }));
    loadActions = vi.fn().mockReturnValue(of([]));
    loadActors = vi.fn().mockReturnValue(of({ content: [], page: 0, size: 100, total: 0 }));
    notifyError = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('lista a trilha com ator, ação traduzida e data formatada', () => {
    items.set([ENTRY]);
    total.set(1);
    configure();

    const fixture = TestBed.createComponent(AdminAudit);
    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('Lorran');
    expect(text).toContain('lorran@mycarshub.app.br');
    // Enum cru vira rótulo legível em pt-BR, mas o valor cru não vaza na UI.
    expect(text).toContain('Situação da empresa alterada');
    expect(text).not.toContain('COMPANY_STATUS_CHANGED');
    expect(text).toContain('04/08/2026');
    expect(text).toContain('Empresa');
    expect(load).toHaveBeenCalled();
  });

  it('rotula CONTRACT_TEMPLATE_SAVED em pt-BR sem vazar o código cru no DOM', () => {
    items.set([{ ...ENTRY, id: 'aud-2', action: 'CONTRACT_TEMPLATE_SAVED' }]);
    total.set(1);
    actions.set(['CONTRACT_TEMPLATE_SAVED']);
    configure();

    const fixture = TestBed.createComponent(AdminAudit);
    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('Template de contrato salvo');
    expect(text).not.toContain('CONTRACT_TEMPLATE_SAVED');
  });

  it.each([
    ['RENTAL_CHARGES_RENEGOTIATED', 'Cobranças renegociadas (acordo)'],
    ['RENTAL_CHARGE_RECEIVED_OUTSIDE', 'Recebida por fora (locadora)'],
    ['RENTAL_CHARGE_AGREEMENT_NEEDS_ATTENTION', 'Acordo precisa de atenção'],
    ['CHARGE_MARKED_RECEIVED_OUTSIDE', 'Recebida por fora (admin)'],
  ])('FEAT-0573: rotula %s como "%s"', (action, label) => {
    items.set([{ ...ENTRY, id: 'aud-flex', action, targetType: 'RENTAL' }]);
    total.set(1);
    configure();

    const fixture = TestBed.createComponent(AdminAudit);
    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain(label);
    expect(text).not.toContain(action);
  });

  it('popula o dropdown de ações a partir do endpoint, sem hardcode', () => {
    actions.set(['BLOG_POST_PUBLISHED', 'USER_STATUS_CHANGED']);
    configure();

    const fixture = TestBed.createComponent(AdminAudit);
    fixture.detectChanges();

    expect(loadActions).toHaveBeenCalled();
    const options: HTMLOptionElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('select'),
    )
      .flatMap((s) => Array.from((s as HTMLSelectElement).options))
      .map((o) => o as HTMLOptionElement);

    const values = options.map((o) => o.value);
    expect(values).toContain('BLOG_POST_PUBLISHED');
    expect(values).toContain('USER_STATUS_CHANGED');
    const labels = options.map((o) => o.textContent?.trim());
    expect(labels).toContain('Ação: Post publicado');
  });

  it('junta as ações ainda sem nome numa opção só, que filtra por todas elas', () => {
    actions.set(['ZAPPED_ONE', 'BLOG_POST_PUBLISHED', 'ZAPPED_TWO', 'WIDGET_CREATED']);
    configure();
    const fixture = TestBed.createComponent(AdminAudit);
    fixture.detectChanges();

    const select: HTMLSelectElement = fixture.nativeElement.querySelector(
      '[data-testid="action-filter"]',
    );
    expect(Array.from(select.options).map((o) => o.textContent?.trim())).toEqual([
      'Ação: Todas',
      'Ação: Post publicado',
      'Ação: Outras ações',
    ]);

    load.mockClear();
    select.value = select.options[2].value;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(load).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ZAPPED_ONE,ZAPPED_TWO,WIDGET_CREATED', page: 0 }),
    );
    expect(select.selectedIndex).toBe(2);
  });

  it('refaz a busca com o filtro de ação cru e volta para a primeira página', () => {
    items.set([ENTRY]);
    total.set(1);
    actions.set(['BLOG_POST_PUBLISHED']);
    actors.set(ACTORS);
    configure();

    const fixture = TestBed.createComponent(AdminAudit);
    fixture.detectChanges();
    load.mockClear();

    const component = fixture.componentInstance as unknown as {
      setActionFilter: (v: string) => void;
      setActorFilter: (v: string) => void;
      setRange: (r: { from: string; to: string }) => void;
    };
    component.setActionFilter('BLOG_POST_PUBLISHED');
    component.setActorFilter('usr-1');
    component.setRange({ from: '2026-08-01', to: '2026-08-04' });
    fixture.detectChanges();

    expect(load).toHaveBeenCalled();
    const lastArgs = load.mock.calls[load.mock.calls.length - 1][0];
    // O filtro manda o nome do enum cru — traduzir aqui daria 400 no backend.
    expect(lastArgs).toMatchObject({
      action: 'BLOG_POST_PUBLISHED',
      actorUserId: 'usr-1',
      from: '2026-08-01',
      to: '2026-08-04',
      page: 0,
      size: 20,
    });
  });

  it('mostra o estado vazio quando não há registros', () => {
    configure();

    const fixture = TestBed.createComponent(AdminAudit);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'Nenhuma ação administrativa registrada ainda.',
    );
    expect(fixture.nativeElement.querySelector('table')).toBeNull();
  });

  it('muda o texto do vazio quando há filtros aplicados', () => {
    configure();

    const fixture = TestBed.createComponent(AdminAudit);
    fixture.detectChanges();
    (
      fixture.componentInstance as unknown as { setActionFilter: (v: string) => void }
    ).setActionFilter('BLOG_POST_PUBLISHED');
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'Nenhuma ação registrada com esses filtros.',
    );
  });

  it('mostra a falha de carregamento inline, sem toast', () => {
    const error = new HttpErrorResponse({
      status: 400,
      error: { message: 'Ação desconhecida: FOO.' },
    });
    load.mockReturnValue(throwError(() => error));
    configure();

    const fixture = TestBed.createComponent(AdminAudit);
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector('app-alert-banner');
    expect(banner).not.toBeNull();
    expect(banner?.textContent).toContain('Ação desconhecida: FOO.');
    expect(banner?.querySelector('[role="alert"]')).not.toBeNull();

    TestBed.inject(ApiErrorService).scheduleSafetyNet(error);
    vi.runAllTimers();
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('escreve a hora no fuso de Brasília: o servidor manda UTC sem sufixo', () => {
    // 01:30 UTC do dia 19 = 22:30 do dia 18 em Brasília.
    items.set([{ ...ENTRY, createdDate: '2026-11-19T01:30:00' }]);
    total.set(1);
    configure();

    const fixture = TestBed.createComponent(AdminAudit);
    fixture.detectChanges();

    const when: HTMLElement = fixture.nativeElement.querySelector('[data-testid="audit-when"]');
    expect(when.textContent).toContain('18/11/2026');
    expect(when.textContent).toContain('22:30');
    expect(when.getAttribute('title')).toContain('18 de novembro de 2026 às 22:30:00');
    expect(when.getAttribute('title')).toContain('horário de Brasília');
  });

  it('nunca mostra o código cru: ação nova vira frase em português', () => {
    items.set([
      { ...ENTRY, id: 'n1', action: 'ANNOUNCEMENT_MEDIA_SET', targetType: 'ANNOUNCEMENT' },
      { ...ENTRY, id: 'n2', action: 'WIDGET_GADGET_CREATED', targetType: 'WIDGET_GADGET' },
    ]);
    total.set(2);
    configure();

    const fixture = TestBed.createComponent(AdminAudit);
    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('Mídia da novidade trocada');
    expect(text).toContain('Novidade');
    expect(text).toContain('Criação');
    expect(text).toContain('Outro registro');
    expect(text).not.toMatch(/widget|gadget/i);
    expect(text).not.toMatch(/[A-Z]+_[A-Z]+/);
  });

  it('abre a folha de detalhes com o que foi gravado ao tocar na linha', () => {
    items.set([ENTRY]);
    total.set(1);
    configure();

    const fixture = TestBed.createComponent(AdminAudit);
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('[data-row]') as HTMLElement).click();
    fixture.detectChanges();

    const sheet: HTMLElement = fixture.nativeElement.querySelector('[data-testid="audit-detail"]');
    expect(sheet).not.toBeNull();
    expect(sheet.textContent).toContain('11111111-2222-3333-4444-555566667777');
    expect(sheet.querySelector('[data-testid="audit-payload"]')?.textContent).toContain(
      'active: true -> false',
    );
  });

  it('Limpar filtros zera ação e período e desmarca o MESMO seletor (clear), sem recriá-lo', () => {
    configure();
    const fixture = TestBed.createComponent(AdminAudit);
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      setActionFilter: (v: string) => void;
      clearFilters: () => void;
    };
    component.setActionFilter('BLOG_POST_PUBLISHED');
    fixture.detectChanges();
    const picker: HTMLElement = fixture.nativeElement.querySelector('app-date-range-picker');
    const sevenDays = Array.from(picker.querySelectorAll<HTMLElement>('[role="radio"]')).find(
      (b) => b.textContent?.trim() === '7 dias',
    )!;
    sevenDays.click();
    fixture.detectChanges();
    expect(picker.querySelector('[aria-checked="true"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="audit-period-all"]')).toBeNull();

    load.mockClear();
    component.clearFilters();
    fixture.detectChanges();

    const after: HTMLElement = fixture.nativeElement.querySelector('app-date-range-picker');
    expect(after).toBe(picker);
    expect(after.querySelector('[aria-checked="true"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="audit-period-all"]')).not.toBeNull();
    expect(load.mock.calls[load.mock.calls.length - 1][0]).toMatchObject({
      action: '',
      from: '',
      to: '',
      page: 0,
    });
  });

  it('"Limpar período" do seletor volta a todo o histórico; datas futuras não podem ser escolhidas', () => {
    configure();
    const fixture = TestBed.createComponent(AdminAudit);
    fixture.detectChanges();
    const picker: HTMLElement = fixture.nativeElement.querySelector('app-date-range-picker');
    // Nada marcado ao abrir: sem o link de limpar.
    expect(picker.querySelector('[data-range-clear]')).toBeNull();

    Array.from(picker.querySelectorAll<HTMLElement>('[role="radio"]'))
      .find((b) => b.textContent?.trim() === 'Personalizado')!
      .click();
    fixture.detectChanges();
    const max = todayInBusinessTz();
    for (const input of Array.from(picker.querySelectorAll<HTMLInputElement>('input[type="date"]'))) {
      expect(input.getAttribute('max')).toBe(max);
    }

    Array.from(picker.querySelectorAll<HTMLElement>('[role="radio"]'))
      .find((b) => b.textContent?.trim() === '30 dias')!
      .click();
    fixture.detectChanges();
    expect(load.mock.calls[load.mock.calls.length - 1][0].from).not.toBe('');

    load.mockClear();
    picker.querySelector<HTMLElement>('[data-range-clear]')!.click();
    fixture.detectChanges();
    expect(picker.querySelector('[aria-checked="true"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="audit-period-all"]')).not.toBeNull();
    expect(load.mock.calls[load.mock.calls.length - 1][0]).toMatchObject({ from: '', to: '', page: 0 });
  });
});
