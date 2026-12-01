import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VehicleBonusSheet } from './vehicle-bonus-sheet';
import { AdminVehicleBonusService } from '../../../services/admin-vehicle-bonus.service';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import type { AdminVehicleBonus } from '../../../types/admin-company.types';

/** 01/12/2026 15:00 UTC = 12:00 em São Paulo. */
const NOW = new Date(Date.UTC(2026, 11, 1, 15, 0));

const BONUS: AdminVehicleBonus = {
  quantity: 5,
  endsAt: null,
  reason: 'Parceria Clube do Manolo',
  grantedAt: '2026-12-01T12:00:00',
  active: true,
};

describe('VehicleBonusSheet', () => {
  let save: ReturnType<typeof vi.fn>;
  let remove: ReturnType<typeof vi.fn>;

  function mount(
    opts: { current?: AdminVehicleBonus | null; vehicles?: number; slotsUsed?: number | null; planLimit?: number | null } = {},
  ) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [VehicleBonusSheet],
      providers: [
        ApiErrorService,
        { provide: AdminVehicleBonusService, useValue: { save, remove } },
        {
          provide: NotificationService,
          useValue: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn(), push: vi.fn() },
        },
      ],
    });
    const fixture = TestBed.createComponent(VehicleBonusSheet);
    fixture.componentRef.setInput('companyId', 'co-1');
    fixture.componentRef.setInput('companyName', 'Clube do Manolo');
    fixture.componentRef.setInput('planLabel', 'Pro');
    fixture.componentRef.setInput('planLimit', opts.planLimit === undefined ? 25 : opts.planLimit);
    fixture.componentRef.setInput('vehicles', opts.vehicles ?? 25);
    fixture.componentRef.setInput('slotsUsed', opts.slotsUsed === undefined ? (opts.vehicles ?? 25) : opts.slotsUsed);
    fixture.componentRef.setInput('current', opts.current ?? null);
    fixture.componentRef.setInput('now', NOW);
    fixture.detectChanges();
    return fixture;
  }

  function q<T extends HTMLElement>(f: ComponentFixture<VehicleBonusSheet>, id: string): T {
    return (f.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`) as T;
  }

  function type(f: ComponentFixture<VehicleBonusSheet>, id: string, value: string): void {
    const input = q<HTMLInputElement>(f, id);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    f.detectChanges();
  }

  function text(f: ComponentFixture<VehicleBonusSheet>): string {
    return ((f.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    save = vi.fn((_id: string, body: { quantity: number; endsAt: string | null; reason: string | null }) =>
      of({ ...BONUS, quantity: body.quantity, endsAt: body.endsAt, reason: body.reason }),
    );
    remove = vi.fn(() => of(undefined));
  });

  afterEach(() => vi.useRealTimers());

  describe('sem bônus', () => {
    it('abre como "Dar veículos bônus" com 5 e o resumo do limite', () => {
      const f = mount();
      expect(text(f)).toContain('Dar veículos bônus');
      expect(text(f)).toContain('Clube do Manolo está no Pro, com 25 de 25 veículos.');
      expect(q<HTMLInputElement>(f, 'bonus-quantity').value).toBe('5');
      expect(q(f, 'bonus-summary').textContent?.replace(/\s+/g, ' ')).toContain('25 do Pro + 5 bônus');
      expect(q(f, 'bonus-new-limit').textContent?.trim()).toBe('30');
      expect(q<HTMLButtonElement>(f, 'bonus-submit').textContent?.trim()).toBe('Dar bônus');
      expect(q(f, 'bonus-cancel')).not.toBeNull();
      expect(q(f, 'bonus-remove')).toBeNull();
      expect(text(f)).toContain('Em branco, vale até você tirar.');
    });

    it('− e + mudam a quantidade, o resumo acompanha e o − para no 1', () => {
      const f = mount();
      q<HTMLButtonElement>(f, 'bonus-plus').click();
      f.detectChanges();
      expect(q<HTMLInputElement>(f, 'bonus-quantity').value).toBe('6');
      expect(q(f, 'bonus-new-limit').textContent?.trim()).toBe('31');

      for (let i = 0; i < 10; i++) {
        q<HTMLButtonElement>(f, 'bonus-minus').click();
        f.detectChanges();
      }
      expect(q<HTMLInputElement>(f, 'bonus-quantity').value).toBe('1');
      expect(q<HTMLButtonElement>(f, 'bonus-minus').disabled).toBe(true);
    });

    it('envia quantidade, data nula e motivo, e avisa quem abriu', () => {
      const f = mount();
      const saved = vi.fn();
      f.componentInstance.saved.subscribe(saved);
      q<HTMLButtonElement>(f, 'bonus-plus').click();
      type(f, 'bonus-reason', '  Parceria Clube do Manolo  ');
      q<HTMLButtonElement>(f, 'bonus-submit').click();
      f.detectChanges();

      expect(save).toHaveBeenCalledWith('co-1', { quantity: 6, endsAt: null, reason: 'Parceria Clube do Manolo' });
      expect(saved).toHaveBeenCalledWith(expect.objectContaining({ quantity: 6, endsAt: null }));
    });

    it('com data, manda yyyy-MM-dd; motivo em branco vai nulo', () => {
      const f = mount();
      type(f, 'bonus-ends', '2027-03-31');
      type(f, 'bonus-reason', '   ');
      q<HTMLButtonElement>(f, 'bonus-submit').click();

      expect(save).toHaveBeenCalledWith('co-1', { quantity: 5, endsAt: '2027-03-31', reason: null });
    });

    it('"Sem data" limpa a data escolhida', () => {
      const f = mount();
      type(f, 'bonus-ends', '2027-03-31');
      q<HTMLButtonElement>(f, 'bonus-ends-clear').click();
      f.detectChanges();
      q<HTMLButtonElement>(f, 'bonus-submit').click();

      expect(save).toHaveBeenCalledWith('co-1', expect.objectContaining({ endsAt: null }));
    });

    it('não envia com quantidade zero, vazia ou data no passado', () => {
      const f = mount();
      type(f, 'bonus-quantity', '0');
      expect(q<HTMLButtonElement>(f, 'bonus-submit').disabled).toBe(true);
      expect(q(f, 'bonus-quantity-error').textContent).toContain('pelo menos 1');

      type(f, 'bonus-quantity', '');
      expect(q<HTMLButtonElement>(f, 'bonus-submit').disabled).toBe(true);
      expect(q(f, 'bonus-quantity-error').textContent).toContain('Informe quantos veículos');

      type(f, 'bonus-quantity', '501');
      expect(q<HTMLButtonElement>(f, 'bonus-submit').disabled).toBe(true);
      expect(q(f, 'bonus-quantity-error').textContent).toContain('No máximo 500');

      type(f, 'bonus-quantity', '3');
      type(f, 'bonus-ends', '2026-11-30');
      expect(q<HTMLButtonElement>(f, 'bonus-submit').disabled).toBe(true);
      expect(text(f)).toContain('A data não pode ser antes de hoje.');

      (f.nativeElement as HTMLElement).querySelector('form')?.dispatchEvent(new Event('submit'));
      expect(save).not.toHaveBeenCalled();

      type(f, 'bonus-ends', '2026-12-01');
      expect(q<HTMLButtonElement>(f, 'bonus-submit').disabled).toBe(false);
    });

    it('erro do servidor fica na folha, com o botão de volta', () => {
      save.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'Quantidade inválida.' } })));
      const f = mount();
      const saved = vi.fn();
      f.componentInstance.saved.subscribe(saved);
      q<HTMLButtonElement>(f, 'bonus-submit').click();
      f.detectChanges();

      expect(text(f)).toContain('Quantidade inválida.');
      expect(saved).not.toHaveBeenCalled();
      expect(q<HTMLButtonElement>(f, 'bonus-submit').disabled).toBe(false);
    });

    it('sem teto conhecido, o resumo não inventa número', () => {
      const f = mount({ planLimit: null });
      expect(q(f, 'bonus-new-limit')).toBeNull();
      expect(q(f, 'bonus-summary').textContent?.replace(/\s+/g, ' ')).toContain('o do Pro + 5 bônus');
    });
  });

  describe('com bônus', () => {
    it('abre preenchido, como "Veículos bônus", com Salvar e Tirar o bônus', () => {
      const f = mount({ current: { ...BONUS, endsAt: '2027-03-31' }, vehicles: 28 });
      expect(text(f)).toContain('Veículos bônus');
      expect(text(f)).toContain('Hoje: +5 até 31/03/2027. Clube do Manolo usa 28 de 30.');
      expect(q<HTMLInputElement>(f, 'bonus-quantity').value).toBe('5');
      expect(q<HTMLInputElement>(f, 'bonus-ends').value).toBe('2027-03-31');
      expect(q<HTMLInputElement>(f, 'bonus-reason').value).toBe('Parceria Clube do Manolo');
      expect(q<HTMLInputElement>(f, 'bonus-reason').maxLength).toBe(200);
      expect(q<HTMLButtonElement>(f, 'bonus-submit').textContent?.trim()).toBe('Salvar');
      expect(q(f, 'bonus-remove')?.textContent?.trim()).toBe('Tirar o bônus');
      expect(q(f, 'bonus-cancel')).toBeNull();
    });

    it('sem data de fim, diz "até você tirar"', () => {
      const f = mount({ current: BONUS });
      expect(text(f)).toContain('Hoje: +5 até você tirar.');
    });

    it('com a frota acima do plano, avisa antes de tirar', () => {
      const f = mount({ current: BONUS, vehicles: 28 });
      const warn = q(f, 'bonus-remove-warning');
      expect(warn?.textContent).toContain('Se tirar o bônus agora, ela fica com 28 carros num plano de 25.');
      expect(warn?.textContent).toContain('até ficar abaixo de 25 ou mudar de plano');
    });

    it('dentro do plano, sem aviso', () => {
      expect(q(mount({ current: BONUS, vehicles: 20 }), 'bonus-remove-warning')).toBeNull();
    });

    it('o aviso usa a contagem do teto (slotsUsed), não a do texto', () => {
      const f = mount({ current: BONUS, vehicles: 20, slotsUsed: 27 });
      expect(q(f, 'bonus-remove-warning')?.textContent).toContain('ela fica com 27 carros num plano de 25');
    });

    it('sem a contagem do teto, nenhum aviso (não chuta)', () => {
      expect(q(mount({ current: BONUS, vehicles: 28, slotsUsed: null }), 'bonus-remove-warning')).toBeNull();
    });

    it('Salvar troca o bônus com o PUT', () => {
      const f = mount({ current: BONUS });
      q<HTMLButtonElement>(f, 'bonus-minus').click();
      f.detectChanges();
      q<HTMLButtonElement>(f, 'bonus-submit').click();
      expect(save).toHaveBeenCalledWith('co-1', { quantity: 4, endsAt: null, reason: 'Parceria Clube do Manolo' });
    });

    it('Tirar o bônus chama o DELETE e avisa quem abriu', () => {
      const f = mount({ current: BONUS, vehicles: 28 });
      const removed = vi.fn();
      const closed = vi.fn();
      f.componentInstance.removed.subscribe(removed);
      f.componentInstance.closed.subscribe(closed);
      q<HTMLButtonElement>(f, 'bonus-remove').click();
      f.detectChanges();

      expect(remove).toHaveBeenCalledWith('co-1');
      expect(save).not.toHaveBeenCalled();
      expect(removed).toHaveBeenCalledTimes(1);
      vi.runAllTimers();
      expect(closed).toHaveBeenCalledTimes(1);
    });

    it('falha ao tirar fica na folha e não fecha', () => {
      remove.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      const f = mount({ current: BONUS });
      const removed = vi.fn();
      f.componentInstance.removed.subscribe(removed);
      q<HTMLButtonElement>(f, 'bonus-remove').click();
      f.detectChanges();

      expect(removed).not.toHaveBeenCalled();
      expect(text(f)).toContain('Tirar o bônus');
      expect(q<HTMLButtonElement>(f, 'bonus-remove').disabled).toBe(false);
    });
  });
});
