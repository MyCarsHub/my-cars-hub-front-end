import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../environments/environment';
import {
  CreateInventoryItemRequest,
  InventoryEvent,
  InventoryItem,
  InventoryPhoto,
  OwnerAreaInventoryItem,
  RentalInventoryDiff,
  UpdateInventoryItemRequest,
  UpdateVehicleInventoryRequest,
  VehicleInventory,
} from '../types/inventory.types';
import { PagedResponse } from '../types/paged.types';

const API = environment.apiUrl;

/** Inventário de itens: catálogo da empresa, estado por carro, conferências do aluguel e histórico. */
@Injectable({ providedIn: 'root' })
export class InventoryService {
  private readonly http = inject(HttpClient);

  items(includeInactive = false): Observable<InventoryItem[]> {
    const params = new HttpParams().set('includeInactive', String(includeInactive));
    return this.http
      .get<InventoryItem[] | null>(`${API}/inventory-items`, { params })
      .pipe(map((l) => l ?? []));
  }

  createItem(body: CreateInventoryItemRequest): Observable<InventoryItem> {
    return this.http.post<InventoryItem>(`${API}/inventory-items`, body);
  }

  updateItem(id: string, body: UpdateInventoryItemRequest): Observable<InventoryItem> {
    return this.http.put<InventoryItem>(`${API}/inventory-items/${id}`, body);
  }

  /** Desliga: some das conferências novas; o histórico dos carros fica. */
  disableItem(id: string): Observable<void> {
    return this.http.delete<void>(`${API}/inventory-items/${id}`);
  }

  vehicle(vehicleId: string): Observable<VehicleInventory> {
    return this.http.get<VehicleInventory>(`${API}/vehicles/${vehicleId}/inventory`);
  }

  /** Atualização em lote; devolve o inventário já atualizado. */
  update(vehicleId: string, body: UpdateVehicleInventoryRequest): Observable<VehicleInventory> {
    return this.http.put<VehicleInventory>(`${API}/vehicles/${vehicleId}/inventory`, body);
  }

  history(
    vehicleId: string,
    page: number,
    size = 20,
    itemId?: string,
  ): Observable<PagedResponse<InventoryEvent>> {
    let params = new HttpParams().set('page', String(page)).set('size', String(size));
    if (itemId) params = params.set('itemId', itemId);
    return this.http.get<PagedResponse<InventoryEvent>>(
      `${API}/vehicles/${vehicleId}/inventory/history`,
      { params },
    );
  }

  uploadPhoto(vehicleId: string, itemId: string, file: File): Observable<InventoryPhoto> {
    const form = new FormData();
    form.append('file', file);
    return this.http.post<InventoryPhoto>(
      `${API}/vehicles/${vehicleId}/inventory/${itemId}/photos`,
      form,
    );
  }

  deletePhoto(vehicleId: string, itemId: string, photoId: string): Observable<void> {
    return this.http.delete<void>(
      `${API}/vehicles/${vehicleId}/inventory/${itemId}/photos/${photoId}`,
    );
  }

  rentalDiff(rentalId: string): Observable<RentalInventoryDiff> {
    return this.http.get<RentalInventoryDiff>(`${API}/rentals/${rentalId}/inventory-diff`);
  }

  ownerVehicle(vehicleId: string): Observable<OwnerAreaInventoryItem[]> {
    return this.http
      .get<OwnerAreaInventoryItem[] | null>(`${API}/owner-area/vehicles/${vehicleId}/inventory`)
      .pipe(map((l) => l ?? []));
  }
}
