import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import type { AdminCapabilityCode } from '../../../types/admin-roles.types';
import { AdminPartnerDetailPage } from './admin-partner-detail';
import { AdminPartners } from './admin-partners';
import { AdminPartnersService } from './admin-partners.service';
import { FKM, FKM_DETAIL, MAIS, PARTNER_PLANS, REMOVED } from './partners.testing';

const OWNER: AdminCapabilityCode[] = ['ver', 'empresa.gerir'];
const READONLY: AdminCapabilityCode[] = ['ver'];

describe('Admin › Parceiros', () => {
  let service: {
    list: ReturnType<typeof vi.fn>;
    detail: ReturnType<typeof vi.fn>;
    plans: ReturnType<typeof vi.fn>;
    changePlan: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    searchCompanies: ReturnType<typeof vi.fn>;
  };
  let notifications: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };

  function configure(caps: AdminCapabilityCode[], params = convertToParamMap({ id: 'co-fkm' })): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ApiErrorService,
        { provide: AdminPartnersService, useValue: service },
        { provide: NotificationService, useValue: { ...notifications, warning: vi.fn(), info: vi.fn(), push: vi.fn() } },
        {
          provide: AdminCapabilitiesService,
          useValue: { can: (c: AdminCapabilityCode) => caps.includes(c), ensureLoaded: () => of(null) },
        },
        { provide: ActivatedRoute, useValue: { paramMap: new BehaviorSubject(params) } },
      ],
    });
  }

  const byTest = (el: HTMLElement, id: string): HTMLElement | null =>
    document.querySelector(`[data-testid="${id}"]`) ?? el.querySelector(`[data-testid="${id}"]`);
  const allByTest = (el: HTMLElement, id: string): HTMLElement[] =>
    Array.from(el.querySelectorAll(`[data-testid="${id}"]`));
  const squash = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();

  function openMenu<T>(f: ComponentFixture<T>, label: string): void {
    const trigger = (f.nativeElement as HTMLElement).querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement;
    trigger.click();
    f.detectChanges();
  }

  beforeEach(() => {
    service = {
      list: vi.fn(() => of([FKM, MAIS])),
      detail: vi.fn(() => of(FKM_DETAIL)),
      plans: vi.fn(() => of(PARTNER_PLANS)),
      changePlan: vi.fn((_id: string, planCode: string) =>
        of({ ...FKM, planCode, planName: 'Pro', vehicleLimit: 25 }),
      ),
      remove: vi.fn(() => of(undefined)),
      create: vi.fn(),
      searchCompanies: vi.fn(() => of([])),
    };
    notifications = { success: vi.fn(), error: vi.fn() };
  });

  describe('lista', () => {
    function render(caps = OWNER): { f: ComponentFixture<AdminPartners>; el: HTMLElement } {
      configure(caps);
      const f = TestBed.createComponent(AdminPartners);
      f.detectChanges();
      return { f, el: f.nativeElement as HTMLElement };
    }

    it('um card por parceiro com plano, desde, link e os cinco números (canvas 1)', () => {
      const { el } = render();
      const cards = allByTest(el, 'partner-card');
      expect(cards).toHaveLength(2);
      const fkm = squash(cards[0].textContent);
      expect(fkm).toContain('FKM Veiculos');
      expect(fkm).toContain('Starter');
      expect(fkm).toContain('Parceiro desde 10/11/2026');
      expect(fkm).toContain('mycarshub.app.br/?ref=FKM');
      expect(fkm).toContain('Copiar link');
      expect(fkm).toContain('WhatsApp');
      expect(squash(cards[0].querySelector('[data-testid="stat-signups"]')?.textContent)).toBe('6');
      expect(squash(cards[0].querySelector('[data-testid="stat-revenue"]')?.textContent)).toBe('R$ 160,86');
      expect(squash(byTest(el, 'partners-count')?.textContent)).toBe('2 parceiros');
    });

    it('agendada: "Começa em dd/mm" e "a cobrança no cartão para em dd/mm"', () => {
      const { el } = render();
      expect(squash(allByTest(el, 'partner-card')[1].textContent)).toContain(
        'Começa em 18/12: a cobrança no cartão para em 18/12.',
      );
    });

    it('removido fica na lista: chip Removido, "Removido em dd/mm — 7 dias para assinar", sem link nem ações', () => {
      service.list.mockReturnValue(of([FKM, REMOVED]));
      const { f, el } = render();
      const card = allByTest(el, 'partner-card')[1];
      expect(squash(card.querySelector('[data-testid="partner-removed-chip"]')?.textContent)).toBe('Removido');
      expect(squash(card.querySelector('[data-testid="partner-removed"]')?.textContent)).toBe(
        'Removido em 08/12 — 7 dias para assinar',
      );
      expect(card.querySelector('[data-testid="partner-link"]')).toBeNull();
      expect(squash(byTest(el, 'partners-count')?.textContent)).toBe('1 parceiro');
      openMenu(f, 'Ações do parceiro Velha Parceira');
      expect(byTest(el, 'menu-open-partner')).not.toBeNull();
      expect(byTest(el, 'menu-change-plan')).toBeNull();
      expect(byTest(el, 'menu-remove-partner')).toBeNull();
    });

    it('o WhatsApp é um link para wa.me com o link do parceiro', () => {
      const { el } = render();
      const wa = allByTest(el, 'partner-whatsapp')[0] as HTMLAnchorElement;
      expect(wa.getAttribute('href')).toContain('https://wa.me/?text=');
      expect(decodeURIComponent(wa.getAttribute('href') ?? '')).toContain('https://www.mycarshub.app.br/?ref=FKM');
      expect(wa.getAttribute('rel')).toContain('noopener');
    });

    it('com empresa.gerir, o ⋮ do topo tem "Tornar parceiro" e abre a folha', () => {
      const { f, el } = render();
      openMenu(f, 'Ações da página');
      byTest(el, 'menu-make-partner')!.click();
      f.detectChanges();
      expect(byTest(el, 'make-partner-sheet')).not.toBeNull();
    });

    it('sem empresa.gerir, não há ⋮ do topo nem Trocar/Remover', () => {
      const { f, el } = render(READONLY);
      expect(byTest(el, 'partners-page-actions')).toBeNull();
      openMenu(f, 'Ações do parceiro FKM Veiculos');
      expect(byTest(el, 'menu-open-partner')).not.toBeNull();
      expect(byTest(el, 'menu-change-plan')).toBeNull();
      expect(byTest(el, 'menu-remove-partner')).toBeNull();
    });

    it('remover pelo ⋮ do card confirma, chama o DELETE e tira o card', () => {
      const { f, el } = render();
      openMenu(f, 'Ações do parceiro FKM Veiculos');
      byTest(el, 'menu-remove-partner')!.click();
      f.detectChanges();
      expect(squash(document.body.textContent)).toContain('O link mycarshub.app.br/?ref=FKM para de dar os 30% de desconto.');
      const confirm = Array.from(document.querySelectorAll('button')).find(
        (b) => squash(b.textContent) === 'Remover parceiro',
      ) as HTMLButtonElement;
      confirm.click();
      f.detectChanges();
      expect(service.remove).toHaveBeenCalledWith('co-fkm');
      // O servidor mantém o removido (7 dias para assinar): o card fica, marcado.
      expect(allByTest(el, 'partner-card')).toHaveLength(2);
      expect(allByTest(el, 'partner-card')[0].querySelector('[data-testid="partner-removed-chip"]')).not.toBeNull();
      expect(notifications.success).toHaveBeenCalledWith('FKM Veiculos deixou de ser parceira.');
    });

    it('lista vazia diz o que fazer', () => {
      service.list.mockReturnValue(of([]));
      const { el } = render();
      expect(squash(byTest(el, 'partners-empty')?.textContent)).toContain('Nenhum parceiro ainda.');
    });
  });

  describe('detalhe', () => {
    function render(caps = OWNER): { f: ComponentFixture<AdminPartnerDetailPage>; el: HTMLElement } {
      configure(caps);
      const f = TestBed.createComponent(AdminPartnerDetailPage);
      f.detectChanges();
      return { f, el: f.nativeElement as HTMLElement };
    }

    it('cabeçalho com Parceiro + plano e "desde · código" (canvas 5)', () => {
      const { el } = render();
      expect(service.detail).toHaveBeenCalledWith('co-fkm');
      expect(squash(byTest(el, 'partner-chip')?.textContent)).toBe('Parceiro');
      expect(squash(byTest(el, 'partner-plan-chip')?.textContent)).toBe('Starter');
      expect(squash(el.textContent)).toContain('Parceiro desde 10/11/2026 · código FKM');
    });

    it('locadoras indicadas com o status no chip e quanto pagou', () => {
      const { el } = render();
      const rows = allByTest(el, 'referred-row');
      expect(rows).toHaveLength(4);
      expect(squash(byTest(el, 'referred-count')?.textContent)).toBe('4');
      expect(squash(rows[3].querySelector('[data-testid="referred-chip"]')?.textContent)).toBe('Sem assinatura');
      expect(squash(rows[0].textContent)).toContain('Locadora Rota Sul');
      expect(squash(rows[0].textContent)).toContain('Entrou em 14/11');
      expect(squash(rows[0].querySelector('[data-testid="referred-chip"]')?.textContent)).toBe('Pagando');
      expect(squash(rows[0].querySelector('[data-testid="referred-paid"]')?.textContent)).toBe('R$ 104,93');
      expect(squash(rows[1].querySelector('[data-testid="referred-chip"]')?.textContent)).toBe('Teste');
      expect(squash(rows[2].querySelector('[data-testid="referred-chip"]')?.textContent)).toBe('Bloqueada');
      expect(rows[0].getAttribute('href')).toBe('/admin/companies/r1');
    });

    it('⋮: Trocar plano, Remover e Abrir a empresa para quem tem empresa.gerir', () => {
      const { f, el } = render();
      openMenu(f, 'Ações do parceiro');
      expect(byTest(el, 'action-change-plan')).not.toBeNull();
      expect(byTest(el, 'action-remove-partner')).not.toBeNull();
      expect(byTest(el, 'action-open-company')).not.toBeNull();
    });

    it('removido: chip Removido, a linha dos 7 dias, sem link e só Abrir a empresa no ⋮', () => {
      service.detail.mockReturnValue(of({ ...FKM_DETAIL, active: false, removedAt: '2026-12-08T10:00:00-03:00' }));
      const { f, el } = render();
      expect(squash(byTest(el, 'partner-chip')?.textContent)).toBe('Removido');
      expect(squash(byTest(el, 'partner-status-line')?.textContent)).toBe('Removido em 08/12 — 7 dias para assinar');
      expect(byTest(el, 'partner-link-off')).not.toBeNull();
      openMenu(f, 'Ações do parceiro');
      expect(byTest(el, 'action-change-plan')).toBeNull();
      expect(byTest(el, 'action-open-company')).not.toBeNull();
    });

    it('⋮ sem empresa.gerir: só Abrir a empresa', () => {
      const { f, el } = render(READONLY);
      openMenu(f, 'Ações do parceiro');
      expect(byTest(el, 'action-change-plan')).toBeNull();
      expect(byTest(el, 'action-remove-partner')).toBeNull();
      expect(byTest(el, 'action-open-company')).not.toBeNull();
    });

    it('Trocar plano manda o PUT e atualiza o chip do plano', () => {
      const { f, el } = render();
      openMenu(f, 'Ações do parceiro');
      byTest(el, 'action-change-plan')!.click();
      f.detectChanges();
      const sheet = byTest(el, 'change-plan-sheet')!;
      expect(squash(sheet.textContent)).toContain('FKM Veiculos está no Starter, como parceira.');
      expect(squash(sheet.textContent)).toContain('Plano atual');
      const submit = byTest(el, 'change-plan-submit') as HTMLButtonElement;
      expect(submit.disabled).toBe(true);
      sheet.querySelector('[data-testid="partner-plan-PRO"] input')!.dispatchEvent(new Event('change'));
      f.detectChanges();
      expect(squash(byTest(el, 'change-plan-note')?.textContent)).toContain('O limite passa de 15 para 25 veículos agora.');
      expect(squash(submit.textContent)).toBe('Trocar para o Pro');
      submit.click();
      f.detectChanges();
      expect(service.changePlan).toHaveBeenCalledWith('co-fkm', 'PRO_MONTHLY_STRIPE');
      expect(squash(byTest(el, 'partner-plan-chip')?.textContent)).toBe('Pro');
    });
  });
});
