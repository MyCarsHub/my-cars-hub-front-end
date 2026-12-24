import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { BackLink } from '../../../components/core/back-link/back-link';
import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { RouterLink } from '@angular/router';
import { UiNext } from '../../../services/ui-next.service';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { ApiErrorService } from '../../../services/api-error.service';
import { InventoryService } from '../../../services/inventory.service';
import { NotificationService } from '../../../services/notification.service';
import { InventoryItem } from '../../../types/inventory.types';
import { InventoryItemForm, InventoryItemSheet } from './inventory-item-sheet';

const MENU_ITEM = 'w-full text-left text-base px-4 py-3 text-fg-soft hover:bg-canvas min-h-[44px]';

/**
 * Configurações → Inventário: os itens que a locadora confere em cada carro. Vem com os dez
 * padrão (estepe, macaco, chave de roda...); dá para renomear, mudar a quantidade, desligar e
 * criar os próprios. Desligar não apaga: o histórico dos carros continua apontando para o item.
 */
@Component({
  selector: 'app-inventory-items',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ListChevron,
    DefaultPageLayout,
    BackLink,
    AlertBanner,
    ListGroup,
    ListRow,
    StatusChip,
    ActionsMenu,
    InventoryItemSheet,
  ],
  template: `
    <app-default-page-layout
      title="Inventário dos carros"
      [description]="ui.on() ? 'O que você confere na entrega e na devolução.' : 'Os itens que você confere em cada carro na entrega e na devolução do aluguel.'"
    >
      <app-back-link link="/configuracoes" label="Voltar para Configurações" placement="top" />

      <div class="space-y-4 sm:space-y-6">
        @if (loadError(); as message) {
          <app-alert-banner variant="error" [message]="message" />
        }
        @if (actionError(); as message) {
          <app-alert-banner variant="error" [message]="message" />
        }

        <div class="flex justify-end">
          <button type="button" data-item-new (click)="openNew()"
            class="w-full sm:w-auto min-h-12 px-5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white font-semibold
                   press focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2">
            Novo item
          </button>
        </div>

        @if (loading()) {
          <div class="h-40 rounded-2xl bg-placeholder-fill animate-pulse" aria-busy="true"></div>
        } @else {
          <app-list-group [heading]="activeHeading()">
            @for (item of active(); track item.id) {
              <div appListRow data-item-row>
                <span class="t">
                  <b>{{ item.name }}</b>
                  <small class="tabular-nums">{{ quantityLabel(item) }}</small>
                </span>
                <app-actions-menu [label]="'Ações de ' + item.name" [menuWidth]="208">
                  <button type="button" role="menuitem" data-item-edit [class]="menuItem" (click)="openEdit(item)">Editar</button>
                  <button type="button" role="menuitem" data-item-disable [class]="menuItem" (click)="setActive(item, false)">Desligar</button>
                </app-actions-menu>
              </div>
            } @empty {
              <div appListRow><span class="t"><small>Nenhum item ligado.</small></span></div>
            }
          </app-list-group>

          @if (inactive().length > 0) {
            <app-list-group heading="Desligados">
              @for (item of inactive(); track item.id) {
                <div appListRow data-item-row-off>
                  <span class="t">
                    <b>{{ item.name }}</b>
                    <small>Fora das conferências novas</small>
                  </span>
                  <app-status-chip size="sm" tone="neutral">Desligado</app-status-chip>
                  <app-actions-menu [label]="'Ações de ' + item.name" [menuWidth]="208">
                    <button type="button" role="menuitem" data-item-enable [class]="menuItem" (click)="setActive(item, true)">Religar</button>
                  </app-actions-menu>
                </div>
              }
            </app-list-group>
          }

          @if (ui.on()) {
            <app-list-group heading="Onde é usado" class="enter-up">
              <a appListRow routerLink="/vistorias" data-used-inspections>
                <span class="t"><b>Vistoria de entrega</b><small>Cada item vira uma conferência</small></span>
                <app-list-chevron />
              </a>
              <a appListRow routerLink="/alugueis" data-used-rentals>
                <span class="t"><b>Devolução do aluguel</b><small>Mostra o que falta</small></span>
                <app-list-chevron />
              </a>
            </app-list-group>
          }
        }
      </div>
    </app-default-page-layout>

    @if (sheetOpen()) {
      <app-inventory-item-sheet
        [item]="editingItem()"
        [saving]="saving()"
        [serverError]="sheetError()"
        (save)="save($event)"
        (closed)="sheetOpen.set(false)"
      />
    }
  `,
})
export class InventoryItems implements OnInit {
  private readonly api = inject(InventoryService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notify = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly ui = inject(UiNext);

  protected readonly menuItem = MENU_ITEM;
  protected readonly items = signal<InventoryItem[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly sheetOpen = signal(false);
  protected readonly editingItem = signal<InventoryItem | null>(null);
  protected readonly saving = signal(false);
  protected readonly sheetError = signal<string | null>(null);

  protected readonly active = computed(() => this.sorted(this.items().filter((i) => i.active)));
  protected readonly inactive = computed(() => this.sorted(this.items().filter((i) => !i.active)));
  protected readonly activeHeading = computed(() => `Conferidos em cada carro (${this.active().length})`);

  ngOnInit(): void {
    this.load();
  }

  protected quantityLabel(item: InventoryItem): string {
    return item.defaultQuantity === 1 ? '1 por carro' : `${item.defaultQuantity} por carro`;
  }

  protected load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api
      .items(true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => {
          this.items.set(items);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.loading.set(false);
          this.loadError.set(this.apiErrors.messageFor(err, 'Não foi possível carregar os itens.'));
        },
      });
  }

  protected openNew(): void {
    this.editingItem.set(null);
    this.sheetError.set(null);
    this.sheetOpen.set(true);
  }

  protected openEdit(item: InventoryItem): void {
    this.editingItem.set(item);
    this.sheetError.set(null);
    this.sheetOpen.set(true);
  }

  protected save(form: InventoryItemForm): void {
    if (this.saving()) return;
    const item = this.editingItem();
    const call: Observable<InventoryItem> = item
      ? this.api.updateItem(item.id, {
          name: form.name,
          defaultQuantity: form.defaultQuantity,
          active: item.active,
          sortOrder: item.sortOrder,
        })
      : this.api.createItem({ name: form.name, defaultQuantity: form.defaultQuantity, sortOrder: null });
    this.saving.set(true);
    this.sheetError.set(null);
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.sheetOpen.set(false);
        this.upsert(saved);
        this.notify.success(item ? 'Item atualizado.' : 'Item criado.');
      },
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        this.saving.set(false);
        this.sheetError.set(this.apiErrors.messageFor(err, 'Não foi possível salvar o item.'));
      },
    });
  }

  protected setActive(item: InventoryItem, active: boolean): void {
    this.actionError.set(null);
    const call: Observable<unknown> = active
      ? this.api.updateItem(item.id, {
          name: item.name,
          defaultQuantity: item.defaultQuantity,
          active: true,
          sortOrder: item.sortOrder,
        })
      : this.api.disableItem(item.id);
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.upsert({ ...item, active });
        this.notify.success(active ? 'Item religado.' : 'Item desligado.');
      },
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        this.actionError.set(this.apiErrors.messageFor(err, 'Não foi possível alterar o item.'));
      },
    });
  }

  private upsert(item: InventoryItem): void {
    this.items.update((list) =>
      list.some((i) => i.id === item.id) ? list.map((i) => (i.id === item.id ? item : i)) : [...list, item],
    );
  }

  private sorted(list: InventoryItem[]): InventoryItem[] {
    return [...list].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'pt-BR'));
  }
}
