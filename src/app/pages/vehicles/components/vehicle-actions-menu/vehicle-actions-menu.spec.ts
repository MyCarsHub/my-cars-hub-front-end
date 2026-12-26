import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type PermissionSet,
  STAFF_SETS,
  everyTestAsOwner,
  signInStaff,
} from '../../../../services/staff-access.testing';

import { FineLookupService } from '../../../../services/fine-lookup.service';
import { provideUiNextOn } from '../../../../services/ui-next.testing';

import type { VehicleStatus } from '../../../../types/vehicle.types';
import {
  RENTED_DELETE_HINT,
  RENTED_DELETE_REASON,
  RENTED_LOCK_REASON,
  SOLD_LOCK_HINT,
  VehicleActionsMenu,
  VehicleStatusTarget,
} from './vehicle-actions-menu';

const SOLD_REASON = 'Veículo vendido em 20/08/2026 para Maria.';

@Component({
  imports: [VehicleActionsMenu],
  template: `
    <app-vehicle-actions-menu
      vehicleId="veh-1"
      [status]="status()"
      [sold]="sold()"
      [lockReason]="sold() ? soldReason : null"
      [hasPhoto]="hasPhoto()"
      [busy]="busy()"
      (transition)="events.push('status:' + $event)"
      (sell)="events.push('sell')"
      (undoSale)="events.push('undo')"
      (changePhoto)="events.push('photo')"
      (checkInventory)="events.push('inventory')"
      (newNote)="events.push('note')"
      (delete)="events.push('delete')"
    />
  `,
})
class Host {
  readonly status = signal<VehicleStatus>('AVAILABLE');
  readonly sold = signal(false);
  readonly hasPhoto = signal(true);
  readonly busy = signal(false);
  readonly soldReason = SOLD_REASON;
  readonly events: string[] = [];
}

@Component({
  imports: [VehicleActionsMenu],
  template: `
    <app-vehicle-actions-menu
      variant="sheet"
      vehicleId="veh-1"
      heading="Chevrolet Onix"
      subtitle="TST-0A10"
      status="AVAILABLE"
      [hasPhoto]="true"
      (sell)="events.push('sell')"
    />
  `,
})
class SheetHost {
  readonly events: string[] = [];
}

everyTestAsOwner();

describe.each([
  { look: 'visual de hoje', on: false },
  { look: 'visual novo', on: true },
])('VehicleActionsMenu ($look)', ({ on }) => {
  let lookupStatus: ReturnType<typeof vi.fn>;
  const finesLabel = on ? 'Buscar multas, R$ 5,36' : 'Buscar multas agora · R$ 5,36';

  beforeEach(() => {
    lookupStatus = vi.fn(() => of({ priceCents: 536 }));
    TestBed.configureTestingModule({
      providers: [
        ...(on ? [provideUiNextOn()] : []),
        provideRouter([]),
        { provide: FineLookupService, useValue: { vehicle: lookupStatus } },
      ],
    });
  });

  function render(init: (h: Host) => void = () => undefined) {
    const fixture = TestBed.createComponent(Host);
    init(fixture.componentInstance);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click();
    fixture.detectChanges();
    const items = () => Array.from(root.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
    const item = (key: string) => root.querySelector<HTMLButtonElement>(`[data-menu="${key}"]`);
    const labels = () =>
      items().map((i) => i.querySelector('[data-label]')?.textContent?.replace(/\s/g, ' ').trim());
    return { fixture, root, items, item, labels };
  }

  it('o gatilho é um botão de 44px com nome acessível', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const trigger = (fixture.nativeElement as HTMLElement).querySelector('button')!;
    expect(trigger.getAttribute('aria-label')).toBe('Ações do veículo');
    expect(trigger.className).toContain('w-11 h-11');
  });

  it.each<[VehicleStatus, string[]]>([
    ['AVAILABLE', ['Marcar em manutenção', 'Marcar inativo']],
    ['MAINTENANCE', ['Marcar disponível', 'Marcar inativo']],
    ['INACTIVE', ['Marcar disponível', 'Marcar em manutenção']],
    ['SINISTRO', ['Liberar para aluguel', 'Marcar em manutenção', 'Marcar inativo']],
  ])('%s: os itens, na ordem do canvas', (status, transitions) => {
    const { labels } = render((h) => h.status.set(status));
    expect(labels()).toEqual([
      'Editar',
      'Trocar foto',
      ...transitions,
      'Conferir inventário',
      'Nova vistoria',
      finesLabel,
      'Nova anotação',
      'Vender',
      'Excluir',
    ]);
  });

  it.each<[string, PermissionSet, string[], number]>([
    ['Financeiro', STAFF_SETS.Financeiro, [finesLabel, 'Nova anotação'], 1],
    ['Oficina', STAFF_SETS.Oficina, ['Nova vistoria', finesLabel], 1],
    [
      'Administrativo',
      STAFF_SETS.Administrativo,
      [
        'Editar',
        'Trocar foto',
        'Marcar em manutenção',
        'Marcar inativo',
        'Conferir inventário',
        'Nova vistoria',
        finesLabel,
        'Nova anotação',
      ],
      1,
    ],
    [
      'quem muda carros, vende e exclui',
      { ...STAFF_SETS['Sem nada'], VEHICLES: 'MANAGE', VEHICLE_SELL: 'ON', RECORD_DELETE: 'ON' },
      [
        'Editar',
        'Trocar foto',
        'Marcar em manutenção',
        'Marcar inativo',
        'Conferir inventário',
        'Vender',
        'Excluir',
      ],
      0,
    ],
  ])('%s: só o que a pessoa pode fazer', (_who, permissions, expected, priceReads) => {
    signInStaff(permissions);
    const { labels, root } = render((h) => h.status.set('AVAILABLE'));
    root.querySelector('button')!.dispatchEvent(new Event('focusin', { bubbles: true }));
    expect(labels()).toEqual(expected);
    expect(lookupStatus).toHaveBeenCalledTimes(priceReads);
  });

  it('quem só vê o carro, e mais nada, não tem o menu', () => {
    signInStaff({ ...STAFF_SETS['Sem nada'], VEHICLES: 'VIEW' });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('button')).toBeNull();
  });

  it('sem foto não há Trocar foto: o herói mostra "Adicionar foto"', () => {
    const { item } = render((h) => h.hasPhoto.set(false));
    expect(item('photo')).toBeNull();
  });

  it('livre: cada item avisa a página, e Editar é um link para o formulário', () => {
    const { fixture, item } = render();
    expect(item('edit')?.tagName).toBe('A');
    expect(item('edit')?.getAttribute('href')).toBe('/veiculos/veh-1/editar');
    for (const key of ['photo', 'status-MAINTENANCE', 'status-INACTIVE', 'sell', 'delete']) {
      item(key)!.click();
    }
    expect(fixture.componentInstance.events).toEqual([
      'photo',
      'status:MAINTENANCE',
      'status:INACTIVE',
      'sell',
      'delete',
    ]);
  });

  it('alugado: manutenção, inativo e Excluir travados com o motivo; Editar e Vender livres', () => {
    const { fixture, item } = render((h) => h.status.set('RENTED'));
    for (const key of ['status-MAINTENANCE', 'status-INACTIVE'] as const) {
      expect(item(key)?.disabled).toBe(true);
      expect(item(key)?.getAttribute('title')).toBe(RENTED_LOCK_REASON);
      expect(item(key)?.textContent).toContain(RENTED_LOCK_REASON);
    }
    expect(item('delete')?.disabled).toBe(true);
    expect(item('delete')?.getAttribute('title')).toBe(RENTED_DELETE_REASON);
    expect(item('delete')?.textContent).toContain(on ? RENTED_DELETE_HINT : RENTED_DELETE_REASON);
    expect(item('edit')?.tagName).toBe('A');
    expect(item('sell')?.disabled).toBe(false);
    item('delete')!.click();
    expect(fixture.componentInstance.events).toEqual([]);
  });

  it('vendido: Editar, Excluir e as trocas de status travados; frase curta na linha, a longa no title', () => {
    const { item } = render((h) => {
      h.sold.set(true);
      h.status.set('INACTIVE');
    });
    const edit = item('edit')!;
    expect(edit.tagName).toBe('BUTTON');
    expect(edit.disabled).toBe(true);
    expect(edit.getAttribute('title')).toBe(SOLD_REASON);
    for (const target of ['AVAILABLE', 'MAINTENANCE'] as VehicleStatusTarget[]) {
      const row = item(`status-${target}`)!;
      expect(row.disabled).toBe(true);
      expect(row.getAttribute('title')).toBe(SOLD_REASON);
      expect(row.textContent).toContain(SOLD_LOCK_HINT);
      expect(row.textContent).not.toContain('20/08/2026');
    }
    expect(item('delete')?.disabled).toBe(true);
    expect(item('delete')?.getAttribute('title')).toBe(SOLD_REASON);
    expect(item('photo')).toBeNull();
    expect(item('sell')).toBeNull();
    expect(item('undo-sale')?.disabled).toBe(false);
  });

  it('os quatro atalhos: inventário e anotação avisam a página; vistoria e multas são links do carro', () => {
    const { fixture, item } = render();
    item('inventory')!.click();
    item('note')!.click();
    expect(fixture.componentInstance.events).toEqual(['inventory', 'note']);
    expect(item('note')?.tagName).toBe('BUTTON');
    expect(item('note')?.getAttribute('href')).toBeNull();
    expect(item('inspection')?.getAttribute('href')).toBe('/vistorias/nova?vehicleId=veh-1');
    expect(item('fines-lookup')?.getAttribute('href')).toBe('/veiculos/veh-1/multas');
  });

  it('Buscar multas agora mostra o preço do servidor, lido uma vez ao tocar o menu', () => {
    const { fixture, root, item } = render();
    expect(lookupStatus).toHaveBeenCalledTimes(1);
    expect(lookupStatus).toHaveBeenCalledWith('veh-1');
    expect(item('fines-lookup')?.textContent?.replace(/\s/g, ' ').trim()).toBe(finesLabel);
    root.querySelector('app-vehicle-actions-menu')!.dispatchEvent(new Event('pointerdown'));
    fixture.detectChanges();
    expect(lookupStatus).toHaveBeenCalledTimes(1);
  });

  it('sem preço (a leitura falhou), o item fica só com o nome', () => {
    lookupStatus.mockReturnValue(throwError(() => new Error('x')));
    const { item } = render();
    expect(item('fines-lookup')?.textContent?.trim()).toBe('Buscar multas agora');
  });

  it('vendido: Conferir inventário travado com o motivo (o inventário é só leitura)', () => {
    const { item } = render((h) => h.sold.set(true));
    expect(item('inventory')?.disabled).toBe(true);
    expect(item('inventory')?.getAttribute('title')).toBe(SOLD_REASON);
    expect(item('inventory')?.textContent).toContain(SOLD_LOCK_HINT);
  });

  it.skipIf(on)(
    'celular: o gatilho abre a folha de baixo com os mesmos itens; escolher fecha a folha',
    async () => {
      const fixture = TestBed.createComponent(SheetHost);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const trigger = root.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
      expect(trigger.getAttribute('aria-label')).toBe('Ações do veículo');
      expect(root.querySelector('app-bottom-sheet')).toBeNull();
      trigger.click();
      fixture.detectChanges();
      const sheet = root.querySelector('app-bottom-sheet')!;
      expect(sheet.querySelector('[role="menu"]')).not.toBeNull();
      expect(sheet.querySelectorAll('[role="menuitem"]').length).toBe(10);
      sheet.querySelector<HTMLButtonElement>('[data-menu="sell"]')!.click();
      fixture.detectChanges();
      // A folha sai com a animação (requestClose), não some no mesmo tique.
      expect(root.querySelector('app-bottom-sheet')).not.toBeNull();
      await new Promise((resolve) => setTimeout(resolve, 260));
      fixture.detectChanges();
      expect(fixture.componentInstance.events).toEqual(['sell']);
      expect(root.querySelector('app-bottom-sheet')).toBeNull();
    },
  );

  it('em transição as trocas de status esperam', () => {
    const { item } = render((h) => h.busy.set(true));
    expect(item('status-MAINTENANCE')?.disabled).toBe(true);
    expect(item('status-MAINTENANCE')?.getAttribute('title')).toBeNull();
  });

  it.runIf(on)(
    'visual novo: a variante de folha usa o menu compartilhado, e escolher fecha',
    () => {
      const fixture = TestBed.createComponent(SheetHost);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      root.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click();
      fixture.detectChanges();
      const labels = [...root.querySelectorAll('[aria-modal] [role="menu"] [role="menuitem"]')].map(
        (el) => el.querySelector('[data-label]')?.textContent?.trim(),
      );
      expect(root.querySelector('[aria-modal] h2')!.textContent).toBe('Chevrolet Onix');
      expect(root.querySelector('[aria-modal] header p')!.textContent).toBe('TST-0A10');
      expect(labels[0]).toBe('Editar');
      expect(labels.at(-1)).toBe('Excluir');
      root.querySelector<HTMLButtonElement>('[data-menu="sell"]')!.click();
      fixture.detectChanges();
      expect(fixture.componentInstance.events).toEqual(['sell']);
      expect(root.querySelector('[aria-haspopup="menu"]')!.getAttribute('aria-expanded')).toBe(
        'false',
      );
    },
  );
});
