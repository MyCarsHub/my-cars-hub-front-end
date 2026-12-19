import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';

import type { VehicleStatus } from '../../../../types/vehicle.types';
import {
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

describe('VehicleActionsMenu', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  function render(init: (h: Host) => void = () => undefined) {
    const fixture = TestBed.createComponent(Host);
    init(fixture.componentInstance);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click();
    fixture.detectChanges();
    const items = () => Array.from(root.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
    const item = (key: string) => root.querySelector<HTMLButtonElement>(`[data-menu="${key}"]`);
    const labels = () => items().map((i) => i.querySelector('span')?.textContent?.trim());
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
    [
      'AVAILABLE',
      ['Editar', 'Trocar foto', 'Marcar em manutenção', 'Marcar inativo', 'Vender', 'Excluir'],
    ],
    [
      'MAINTENANCE',
      ['Editar', 'Trocar foto', 'Marcar disponível', 'Marcar inativo', 'Vender', 'Excluir'],
    ],
    [
      'INACTIVE',
      ['Editar', 'Trocar foto', 'Marcar disponível', 'Marcar em manutenção', 'Vender', 'Excluir'],
    ],
    [
      'SINISTRO',
      [
        'Editar',
        'Trocar foto',
        'Liberar para aluguel',
        'Marcar em manutenção',
        'Marcar inativo',
        'Vender',
        'Excluir',
      ],
    ],
  ])('%s: os itens, na ordem do canvas', (status, expected) => {
    const { labels } = render((h) => h.status.set(status));
    expect(labels()).toEqual(expected);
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
    expect(item('delete')?.textContent).toContain(RENTED_DELETE_REASON);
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

  it('em transição as trocas de status esperam', () => {
    const { item } = render((h) => h.busy.set(true));
    expect(item('status-MAINTENANCE')?.disabled).toBe(true);
    expect(item('status-MAINTENANCE')?.getAttribute('title')).toBeNull();
  });
});
