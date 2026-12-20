import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BackLink } from '../../../components/core/back-link/back-link';
import { ConfirmDialog } from '../../../components/core/confirm-dialog/confirm-dialog';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import {
  ReimbursementItem,
  ReimbursementList,
} from '../../../components/owner-payouts/reimbursement-list';
import {
  EditableReimbursement,
  ReimbursementSheet,
  ReimbursementVehicleOption,
} from '../../../components/owner-payouts/reimbursement-sheet';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import { OwnerReimbursementsService } from '../../../services/owner-reimbursements.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { Reimbursement } from '../../../types/owner-period.types';
import { Vehicle } from '../../../types/vehicle.types';
import { formatVehicleLabel } from '../../../utils/display-format';

/**
 * Reembolsos ao proprietário de um carro (pedágio na tag do dono, combustível…): lista,
 * novo, editar e excluir. Cada um entra no repasse do período em que aconteceu, sem taxa.
 * Período já repassado recusa a mudança; a mensagem do back aparece na folha ou no aviso.
 */
@Component({
  selector: 'app-gerencia-reimbursements',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    DefaultPageLayout,
    BackLink,
    AlertBanner,
    ConfirmDialog,
    ReimbursementList,
    ReimbursementSheet,
  ],
  template: `
    <app-default-page-layout title="Reembolsos ao proprietário" [description]="description()">
      <app-back-link
        pageBack
        placement="top"
        [link]="['/veiculos', vehicleId]"
        [label]="backLabel()"
      />

      @if (vehicle()?.ownerId) {
        <div pageActions>
          <button
            type="button"
            data-new-reimbursement
            (click)="sheet.set({ item: null })"
            class="press w-full md:w-auto min-h-11 px-5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold
                   inline-flex items-center justify-center gap-2 shadow-sm transition-colors duration-150
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            Novo reembolso
          </button>
        </div>
      }

      <div class="flex flex-col gap-5">
        @if (error(); as loadError) {
          <app-alert-banner variant="error">
            {{ loadError }}
            <button
              type="button"
              (click)="load()"
              class="ml-2 underline font-semibold min-h-11 cursor-pointer"
            >
              Tentar novamente
            </button>
          </app-alert-banner>
        } @else if (loading()) {
          <div
            class="h-64 rounded-2xl bg-surface-sunken dark:bg-placeholder-fill animate-pulse"
            aria-hidden="true"
          ></div>
          <span class="sr-only" role="status">Carregando os reembolsos</span>
        } @else if (!vehicle()?.ownerId) {
          <div
            class="rounded-2xl bg-surface px-6 py-10 flex flex-col items-center text-center gap-3 enter-up"
            data-no-owner
          >
            <h2 class="text-lg font-semibold text-fg text-balance">
              Este carro não tem proprietário cadastrado
            </h2>
            <p class="max-w-md text-sm text-fg-muted text-pretty">
              Reembolsos somam ao repasse do dono do carro. Escolha o proprietário no cadastro do
              veículo para registrá-los.
            </p>
            <a
              [routerLink]="['/veiculos', vehicleId, 'editar']"
              class="press mt-1 min-h-11 px-5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold inline-flex items-center
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
              >Editar o veículo</a
            >
          </div>
        } @else {
          <section
            class="rounded-2xl bg-surface p-4 lg:p-6 flex flex-col gap-4 enter-up"
            aria-labelledby="rb-list-title"
          >
            <div class="flex items-baseline justify-between gap-4">
              <h2 id="rb-list-title" class="text-base font-semibold text-fg">
                Despesas reembolsadas
              </h2>
              <span class="text-sm text-fg-subtle tabular-nums" data-rb-total>{{ count() }}</span>
            </div>
            @if (items().length === 0) {
              <div class="py-8 text-center flex flex-col items-center gap-2" data-rb-empty>
                <p class="text-sm font-semibold text-fg">Nenhum reembolso ainda.</p>
                <p class="max-w-sm text-sm text-fg-muted text-pretty">
                  Pedágio cobrado na tag do proprietário, combustível ou lavagem pagos por ele:
                  registre aqui e o valor volta no repasse, sem taxa.
                </p>
              </div>
            } @else {
              <app-reimbursement-list
                class="-mx-3"
                [items]="items()"
                (edit)="edit($event)"
                (remove)="deleting.set($event)"
              />
            }
            <p class="text-xs text-fg-subtle text-pretty">
              Reembolso com data de um período já repassado entra no próximo repasse em aberto. Os
              que já foram repassados não mudam; para corrigir, desfaça o repasse na prestação de
              contas.
            </p>
          </section>
        }
      </div>
    </app-default-page-layout>

    @if (sheet(); as state) {
      <app-reimbursement-sheet
        [vehicles]="vehicleOption()"
        [reimbursement]="state.item"
        (saved)="onSaved()"
        (closed)="sheet.set(null)"
      />
    }

    <app-confirm-dialog
      [open]="deleting() !== null"
      title="Excluir reembolso"
      message="O reembolso sai do repasse do proprietário."
      confirmLabel="Excluir"
      variant="danger"
      [busy]="busy()"
      (confirmed)="confirmDelete()"
      (cancelled)="deleting.set(null)"
    />
  `,
})
export class GerenciaReimbursements implements OnInit {
  private readonly vehicles = inject(VehiclesService);
  private readonly service = inject(OwnerReimbursementsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);

  protected readonly vehicleId = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
  protected readonly vehicle = signal<Vehicle | null>(null);
  protected readonly list = signal<Reimbursement[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly sheet = signal<{ item: EditableReimbursement | null } | null>(null);
  protected readonly deleting = signal<ReimbursementItem | null>(null);
  protected readonly busy = signal(false);

  /** A volta leva o nome do carro, como as outras sub-páginas (VdMultas, 19/12). */
  protected readonly backLabel = computed(() => {
    const v = this.vehicle();
    return v ? formatVehicleLabel(v.brand, v.model) : 'Veículo';
  });
  protected readonly description = computed(() => {
    const v = this.vehicle();
    if (!v) return '';
    return [v.plate, [v.brand, v.model].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
  });
  protected readonly vehicleOption = computed<ReimbursementVehicleOption[]>(() => [
    { id: this.vehicleId, label: this.description() || 'Este carro' },
  ]);
  protected readonly items = computed<ReimbursementItem[]>(() =>
    [...this.list()]
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .map((r) => ({ ...r, cents: r.amountCents })),
  );
  /** Só a contagem: o valor de cada reembolso aparece na linha dele; a tela não soma dinheiro. */
  protected readonly count = computed(() => {
    const n = this.list().length;
    return n === 1 ? '1 reembolso' : `${n} reembolsos`;
  });

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      vehicle: this.vehicles.getOne(this.vehicleId),
      list: this.service.list({ vehicleId: this.vehicleId }),
    }).subscribe({
      next: ({ vehicle, list }) => {
        this.vehicle.set(vehicle);
        this.list.set(list);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar os reembolsos.'));
      },
    });
  }

  protected edit(item: ReimbursementItem): void {
    const r = this.list().find((x) => x.id === item.id);
    if (r) this.sheet.set({ item: r });
  }

  protected onSaved(): void {
    this.notifications.success('Reembolso salvo.');
    this.service.list({ vehicleId: this.vehicleId }).subscribe({
      next: (list) => this.list.set(list),
      error: (err: unknown) => this.apiErrors.claim(err),
    });
  }

  protected confirmDelete(): void {
    const item = this.deleting();
    if (!item) return;
    this.busy.set(true);
    this.service.remove(item.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.deleting.set(null);
        this.list.update((l) => l.filter((r) => r.id !== item.id));
        this.notifications.success('Reembolso excluído.');
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.deleting.set(null);
        this.notifications.error(
          this.apiErrors.messageFor(err, 'Não foi possível excluir o reembolso.'),
        );
      },
    });
  }
}
