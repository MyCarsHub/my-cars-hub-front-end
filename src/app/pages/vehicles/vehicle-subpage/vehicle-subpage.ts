import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { BackLink } from '../../../components/core/back-link/back-link';
import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { isNoAccess } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { recordRights } from '../../../services/record-rights';
import { VehiclesService } from '../../../services/vehicles.service';
import type { GerenciaSummary } from '../../../types/gerencia-summary.types';
import type { Vehicle } from '../../../types/vehicle.types';
import type { VehiclePendencia } from '../../../types/vehicle-pendencia.types';
import { formatPlate, formatVehicleLabel } from '../../../utils/display-format';
import { VehicleInventorySection } from '../components/vehicle-inventory/vehicle-inventory-section';
import { VehicleIpva } from '../components/vehicle-ipva/vehicle-ipva';
import { VehicleMoneyHero } from '../components/vehicle-money-hero/vehicle-money-hero';
import { VehiclePendencias } from '../components/vehicle-pendencias/vehicle-pendencias';
import { VehicleDocumentsCard } from '../vehicle-documents-card';
import { VehicleFines } from './vehicle-fines';
import { ipvaYearFromQuery } from '../vehicle-detail-query';
import { soldLockReason } from '../vehicle-sale-copy';

/** As sub-páginas do veículo (VdCel, 19/12): cada linha da página leva a uma delas. */
export type VehicleSubpageKind =
  'inventario' | 'documentos' | 'ipva' | 'retorno' | 'pendencias' | 'multas';

export const SUBPAGE_TITLE: Record<VehicleSubpageKind, string> = {
  inventario: 'Inventário',
  documentos: 'Documentos',
  ipva: 'IPVA',
  retorno: 'Retorno do carro',
  pendencias: 'Pendências',
  multas: 'Multas',
};

/** A seção da página do carro de onde a sub-página sai (VdMultas: "Onix · Documentos e obrigações"). */
export const SUBPAGE_SECTION: Record<VehicleSubpageKind, string> = {
  inventario: 'Operação',
  documentos: 'Documentos e obrigações',
  ipva: 'Documentos e obrigações',
  multas: 'Documentos e obrigações',
  retorno: 'Dinheiro',
  pendencias: 'Precisa de atenção',
};

/** A rota diz qual sub-página é (`data.subpage`); fora da lista, Pendências. */
export function subpageKind(value: unknown): VehicleSubpageKind {
  return typeof value === 'string' && value in SUBPAGE_TITLE
    ? (value as VehicleSubpageKind)
    : 'pendencias';
}

/**
 * Casca de uma sub-página: a volta com o nome do carro e o bloco que saiu da página do
 * veículo, o mesmo componente de antes. Só lê; quem resolve é o bloco.
 */
@Component({
  selector: 'app-vehicle-subpage',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    RouterLink,
    AlertBanner,
    DefaultPageLayout,
    BackLink,
    ActionsMenu,
    VehicleInventorySection,
    VehicleIpva,
    VehicleMoneyHero,
    VehiclePendencias,
    VehicleFines,
    VehicleDocumentsCard,
  ],
  template: `
    <app-default-page-layout [title]="title" [description]="description()">
      <!-- A volta leva o carro e a placa (VdMultas); as ações da sub-página dividem a linha. -->
      <div pageBack class="flex items-center justify-between gap-3">
        <app-back-link
          class="min-w-0"
          placement="none"
          data-back
          [link]="['/veiculos', id]"
          [label]="backLabel()"
        />
        @if (kind === 'multas') {
          <app-actions-menu page label="Ações das multas" data-subpage-actions>
            @if (records.change()) {
              <a
                role="menuitem"
                routerLink="/multas/novo"
                [queryParams]="{ vehicleId: id }"
                class="flex items-center px-4 py-3 text-sm text-fg-soft hover:bg-canvas min-h-11"
                >Registrar multa</a
              >
            }
            <a
              role="menuitem"
              [routerLink]="['/veiculos', id, 'multas', 'lista']"
              class="flex items-center px-4 py-3 text-sm text-fg-soft hover:bg-canvas min-h-11"
              >Lista completa, com busca e filtros</a
            >
          </app-actions-menu>
        }
      </div>

      @if (error(); as message) {
        <app-alert-banner variant="error" data-subpage-error>
          {{ message }}
          <button
            type="button"
            (click)="load()"
            class="ml-2 min-h-11 underline font-semibold cursor-pointer"
          >
            Tentar novamente
          </button>
        </app-alert-banner>
      } @else if (denied(); as message) {
        <p class="py-10 text-center text-base text-fg-muted" data-subpage-denied>{{ message }}</p>
      } @else if (vehicle(); as v) {
        <div class="enter-up min-w-0" [attr.data-subpage]="kind">
          @switch (kind) {
            @case ('inventario') {
              <app-vehicle-inventory-section
                [vehicleId]="v.id"
                [locked]="sold()"
                [vehicleLabel]="label()"
              />
            }
            @case ('documentos') {
              <app-vehicle-documents-card variant="rows" [vehicleId]="v.id" />
            }
            @case ('ipva') {
              <app-vehicle-ipva
                [vehicleId]="v.id"
                [sold]="sold()"
                [lockReason]="lockReason()"
                [focusYear]="ipvaYear"
              />
            }
            @case ('retorno') {
              @if (summary(); as s) {
                <app-vehicle-money-hero [finance]="s.finance" [vehicleId]="v.id" [sold]="sold()" />
              } @else {
                <ng-container [ngTemplateOutlet]="skeleton" />
              }
            }
            @case ('pendencias') {
              @if (pendencias(); as items) {
                <app-vehicle-pendencias [items]="items" />
              } @else {
                <ng-container [ngTemplateOutlet]="skeleton" />
              }
            }
            @case ('multas') {
              <app-vehicle-fines [vehicleId]="v.id" [plate]="plate()" />
            }
          }
        </div>
      } @else {
        <ng-container [ngTemplateOutlet]="skeleton" />
      }
    </app-default-page-layout>

    <ng-template #skeleton>
      <div
        class="h-48 rounded-2xl bg-placeholder-fill animate-pulse motion-reduce:animate-none"
        role="status"
        aria-label="Carregando"
      ></div>
    </ng-template>
  `,
})
export class VehicleSubpage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly vehicles = inject(VehiclesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);
  /** Fines of the car. */
  protected readonly records = recordRights('FINES');

  protected readonly id = this.route.snapshot.paramMap.get('id') ?? '';
  protected readonly kind = subpageKind(this.route.snapshot.data['subpage']);
  protected readonly title = SUBPAGE_TITLE[this.kind];
  /** `?ipva=AAAA` vem da página IPVA da frota: o ano que a seção abre. */
  protected readonly ipvaYear = ipvaYearFromQuery(this.route.snapshot.queryParamMap.get('ipva'));
  /** `?conferir=1` vem do menu de 3 pontos ("Conferir inventário"): abre a conferência. */
  private readonly checkOnOpen = this.route.snapshot.queryParamMap.get('conferir') === '1';

  protected readonly vehicle = signal<Vehicle | null>(null);
  protected readonly summary = signal<GerenciaSummary | null>(null);
  protected readonly pendencias = signal<readonly VehiclePendencia[] | null>(null);
  protected readonly error = signal<string | null>(null);
  /** A pessoa da equipe não vê esta parte: uma frase, sem falha nem "Tentar novamente". */
  protected readonly denied = signal<string | null>(null);

  protected readonly sold = computed(() => this.vehicle()?.sale != null);
  protected readonly lockReason = computed(() => soldLockReason(this.vehicle()?.sale ?? null));
  /** "Fiat Argo · RTA-4B21": o carro e a placa, como na prancha. */
  protected readonly backLabel = computed(() => {
    const v = this.vehicle();
    return v ? `${formatVehicleLabel(v.brand, v.model)} · ${formatPlate(v.plate)}` : 'Veículo';
  });
  protected readonly description = computed(() => {
    const v = this.vehicle();
    return v ? `${formatVehicleLabel(v.brand, v.model)} · ${SUBPAGE_SECTION[this.kind]}` : '';
  });
  protected readonly plate = computed(() => formatPlate(this.vehicle()?.plate));
  protected readonly label = computed(() => {
    const v = this.vehicle();
    return v ? `${formatVehicleLabel(v.brand, v.model)} · ${formatPlate(v.plate)}` : null;
  });

  private readonly inventory = viewChild(VehicleInventorySection);

  constructor() {
    // Uma vez só, e só com o inventário lido: `openAll` não abre enquanto carrega. Depois o
    // pedido sai da URL, para recarregar ou voltar não reabrir a conferência.
    let opened = false;
    effect(() => {
      const section = this.inventory();
      if (!this.checkOnOpen || opened || !section || this.sold() || section.loading()) return;
      opened = true;
      untracked(() => {
        section.openAll();
        void this.router.navigate([], {
          queryParams: { conferir: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      });
    });
  }

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.denied.set(null);
    this.read(this.vehicles.getOne(this.id), (v) => this.vehicle.set(v), 'Veículo não encontrado.');
    if (this.kind === 'retorno') {
      this.read(
        this.vehicles.getGerenciaSummary(this.id),
        (s) => this.summary.set(s),
        'Não foi possível carregar os números do carro.',
        'Seu acesso não mostra o retorno do carro.',
      );
    }
    if (this.kind === 'pendencias') {
      this.read(
        this.vehicles.getPendencias(this.id),
        (items) => {
          // Um 200 que não é lista é falha: virar lista vazia diria "Nada a resolver".
          if (Array.isArray(items)) this.pendencias.set(items);
          else this.error.set('Não foi possível carregar as pendências.');
        },
        'Não foi possível carregar as pendências.',
        'Seu acesso não mostra as pendências.',
      );
    }
  }

  private read<T>(
    source: Observable<T>,
    next: (value: T) => void,
    fallback: string,
    noAccess?: string,
  ): void {
    source.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next,
      error: (err: HttpErrorResponse) => {
        if (noAccess && isNoAccess(err)) {
          this.apiErrors.claim(err);
          this.denied.set(noAccess);
        } else this.error.set(this.apiErrors.messageFor(err, fallback));
      },
    });
  }
}
