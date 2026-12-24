import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, Signal, computed, inject, signal } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';

import { EVERY_PAGE_SIZE, everyPage } from '../components/lists/every-page';
import { SearchSelectOption } from '../components/search-select/search-select';
import { environment } from '../../environments/environment';
import { InspectionListItem } from '../types/inspection.types';
import { NOTE_LINK_LABEL, NoteLinkType } from '../types/note.types';
import { Owner } from '../types/owner.types';
import { PagedResponse } from '../types/paged.types';
import { RentalListItemDto } from '../types/rental.types';
import { VehicleListItem } from '../types/vehicle.types';
import { DriverListItem } from '../types/driver.types';
import { TenantResetRegistry } from './tenant-reset.registry';
import { kindLabel } from '../pages/inspections/inspection-view';
import { formatDayMonth, parseServerTime } from '../utils/server-time';

const API = environment.apiUrl;
/** Carros e motoristas vêm todos; os demais tipos, um pedido só (os mais recentes). */
const PICK_SIZE = String(EVERY_PAGE_SIZE);

type OptionsByType = Partial<Record<NoteLinkType, readonly SearchSelectOption[]>>;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

function brDay(iso: string | null | undefined): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return d && m && y ? `${d}/${m}` : '';
}

/**
 * Opções do seletor de vínculo de uma anotação (veículo, aluguel, vistoria, motorista,
 * proprietário). O chip usa o `linkLabel` da própria nota; estas listas só entram no seletor
 * e como reserva quando a nota chega sem rótulo — uma leitura por tipo, até a troca de empresa.
 *
 * Leitura à parte das listas das telas: os serviços de Veículos/Motoristas guardam a página
 * que está na tela, e usá-los aqui trocaria a página de quem está olhando.
 */
@Injectable({ providedIn: 'root' })
export class NoteLinksService {
  private readonly http = inject(HttpClient);
  private readonly options = signal<OptionsByType>({});
  private readonly pending = new Set<NoteLinkType>();

  constructor() {
    inject(TenantResetRegistry).register(() => {
      this.options.set({});
      this.pending.clear();
    });
  }

  /** Opções já carregadas de um tipo (vazio enquanto carrega ou se falhou). */
  optionsFor(type: NoteLinkType): Signal<readonly SearchSelectOption[]> {
    return computed(() => this.options()[type] ?? []);
  }

  /** Rótulo do vínculo: o nome/placa quando a lista já chegou, senão o tipo ("Veículo"). */
  readonly labelOf = computed(() => {
    const byType = this.options();
    return (type: NoteLinkType, id: string | null): string => {
      const hit = id ? byType[type]?.find((o) => o.id === id) : undefined;
      return hit ? hit.title : NOTE_LINK_LABEL[type];
    };
  });

  /** Carrega o tipo uma vez por empresa. Falha vira lista vazia (o chip mostra só o tipo). */
  ensure(type: NoteLinkType): void {
    if (this.options()[type] || this.pending.has(type)) return;
    this.pending.add(type);
    this.fetch(type)
      .pipe(catchError(() => of<readonly SearchSelectOption[]>([])))
      .subscribe((opts) => {
        this.pending.delete(type);
        this.options.update((all) => ({ ...all, [type]: opts }));
      });
  }

  private fetch(type: NoteLinkType): Observable<readonly SearchSelectOption[]> {
    const params = new HttpParams().set('page', '0').set('size', PICK_SIZE);
    switch (type) {
      case 'VEHICLE':
        return everyPage((page) =>
          this.http.get<PagedResponse<VehicleListItem>>(`${API}/vehicles`, { params: params.set('page', page) }),
        ).pipe(
          map((res) =>
            res.content.map((v) => ({ id: v.id, title: v.plate, subtitle: `${v.brand} ${v.model}`.trim() })),
          ),
        );
      case 'DRIVER':
        return everyPage((page) =>
          this.http.get<PagedResponse<DriverListItem>>(`${API}/drivers`, { params: params.set('page', page) }),
        ).pipe(
          map((res) => res.content.map((d) => ({ id: d.id, title: d.name, initials: initials(d.name) }))),
        );
      case 'OWNER':
        return this.http.get<Owner[]>(`${API}/owners`).pipe(
          map((owners) =>
            (owners ?? []).map((o) => ({ id: o.id, title: o.fullName, initials: initials(o.fullName) })),
          ),
        );
      case 'RENTAL':
        return this.http.get<PagedResponse<RentalListItemDto>>(`${API}/rentals`, { params }).pipe(
          map((res) =>
            (res.content ?? []).map((r) => ({
              id: r.id,
              title: [r.vehiclePlate, r.driverName].filter(Boolean).join(' · ') || 'Aluguel',
              subtitle: `${brDay(r.startDate)} a ${brDay(r.endDate)}`,
            })),
          ),
        );
      case 'INSPECTION':
        return this.http.get<PagedResponse<InspectionListItem>>(`${API}/inspections`, { params }).pipe(
          map((res) =>
            (res.content ?? []).map((i) => ({
              id: i.id,
              title: `${kindLabel(i.kind)} · ${i.vehiclePlate ?? 'Vistoria'}`,
              subtitle: formatDayMonth(parseServerTime(i.performedAt)),
            })),
          ),
        );
    }
  }
}
