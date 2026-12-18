import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  InventoryPhotoAdd,
  InventoryPhotoRemove,
  prepareInventoryPhoto,
} from '../../../../components/inventory/inventory-photo-rules';
import { ApiErrorService } from '../../../../services/api-error.service';
import { ImageCompressionService } from '../../../../services/image-compression.service';
import { InventoryService } from '../../../../services/inventory.service';
import { VehicleInventoryItem } from '../../../../types/inventory.types';

/** Janela do «Desfazer» depois do «×» da foto. */
export const INVENTORY_UNDO_MS = 5000;

type PatchItem = (itemId: string, fn: (i: VehicleInventoryItem) => VehicleInventoryItem) => void;

/**
 * Fotos dos itens na conferência do carro: sobem na hora (mesmo se a conferência for
 * cancelada), com a regra de tipo e tamanho de `inventory-photo-rules`; o «×» tira da tela e
 * dá 5 s para desfazer antes do DELETE. Um por bloco de inventário (`providers` do componente).
 */
@Injectable()
export class VehicleInventoryPhotos {
  private readonly api = inject(InventoryService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly compression = inject(ImageCompressionService);
  private readonly destroyRef = inject(DestroyRef);
  private removalTimer: ReturnType<typeof setTimeout> | null = null;
  private vehicleId: () => string = () => '';
  private patch: PatchItem = () => undefined;

  /** Item com foto subindo (ou saindo) agora. */
  readonly busy = signal<string | null>(null);
  /** Erro de foto por item: aparece no próprio passo, não no topo da folha. */
  readonly errors = signal<Readonly<Record<string, string>>>({});
  /** Foto tirada da tela e ainda desfazível; o DELETE só sai quando o prazo acaba. */
  readonly pending = signal<InventoryPhotoRemove | null>(null);

  constructor() {
    // Saiu da tela com uma remoção pendente: a intenção era remover, então grava.
    this.destroyRef.onDestroy(() => this.commit(false));
  }

  bind(vehicleId: () => string, patch: PatchItem): void {
    this.vehicleId = vehicleId;
    this.patch = patch;
  }

  /** Abre a conferência do zero: sem erro velho de outra vez. */
  reset(): void {
    this.errors.set({});
  }

  /** Itens com a foto de remoção pendente já fora da lista (o «Desfazer» a traz de volta). */
  visible(items: readonly VehicleInventoryItem[]): readonly VehicleInventoryItem[] {
    const p = this.pending();
    if (!p) return items;
    return items.map((i) =>
      i.itemId === p.itemId ? { ...i, photos: i.photos.filter((ph) => ph.id !== p.photoId) } : i,
    );
  }

  async add(ev: InventoryPhotoAdd): Promise<void> {
    this.setError(ev.itemId, null);
    this.busy.set(ev.itemId);
    const prepared = await prepareInventoryPhoto(ev.file, this.compression);
    if (!prepared.file) {
      this.busy.set(null);
      this.setError(ev.itemId, prepared.error);
      return;
    }
    this.api
      .uploadPhoto(this.vehicleId(), ev.itemId, prepared.file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (photo) => {
          this.busy.set(null);
          this.patch(ev.itemId, (i) => ({ ...i, photos: [...i.photos, photo] }));
        },
        error: (err: unknown) => {
          this.busy.set(null);
          // 409 do limite de 5 traz a frase do servidor («Remova uma antes»).
          this.setError(ev.itemId, this.apiErrors.messageFor(err, 'Não foi possível enviar a foto.'));
        },
      });
  }

  remove(ev: InventoryPhotoRemove): void {
    this.commit(true);
    this.setError(ev.itemId, null);
    this.pending.set(ev);
    this.removalTimer = setTimeout(() => this.commit(true), INVENTORY_UNDO_MS);
  }

  undo(): void {
    this.clearTimer();
    this.pending.set(null);
  }

  /** Grava a remoção pendente agora (fim do prazo, fechar a folha ou sair da tela). */
  commit(track: boolean): void {
    const ev = this.pending();
    this.clearTimer();
    if (!ev) return;
    this.pending.set(null);
    const call = this.api.deletePhoto(this.vehicleId(), ev.itemId, ev.photoId);
    // Na destruição o componente já foi: o DELETE sai mesmo assim, sem atualizar a tela.
    if (!track) {
      call.subscribe({ error: (err: unknown) => this.apiErrors.claim(err) });
      return;
    }
    this.busy.set(ev.itemId);
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(null);
        this.patch(ev.itemId, (i) => ({ ...i, photos: i.photos.filter((p) => p.id !== ev.photoId) }));
      },
      error: (err: unknown) => {
        this.busy.set(null);
        this.setError(ev.itemId, this.apiErrors.messageFor(err, 'Não foi possível remover a foto.'));
      },
    });
  }

  private clearTimer(): void {
    if (this.removalTimer !== null) clearTimeout(this.removalTimer);
    this.removalTimer = null;
  }

  private setError(itemId: string, message: string | null): void {
    this.errors.update((map) => {
      const next = { ...map };
      if (message) next[itemId] = message;
      else delete next[itemId];
      return next;
    });
  }
}
