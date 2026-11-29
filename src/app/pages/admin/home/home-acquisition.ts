import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, filter, map, of, switchMap } from 'rxjs';

import { PageCard } from '../../../components/core/page-card/page-card';
import { ApiErrorService } from '../../../services/api-error.service';
import type { AcquisitionFunnel, AcquisitionFunnelRow, AdminHomeRange } from '../../../types/admin-home.types';
import { AdminHomeService } from './admin-home.service';
import { dayLabel } from './admin-home.view';

/** Um degrau da linha: número, porcentagem sobre os cadastros do próprio canal e largura da barra. */
export interface FunnelStepView {
  readonly key: 'vehicle' | 'rental' | 'paying';
  readonly label: string;
  readonly n: number;
  readonly pct: number;
  readonly pctLabel: string;
}

export interface FunnelRowView {
  readonly key: string;
  readonly name: string;
  readonly hint: string;
  readonly companies: number;
  readonly steps: readonly FunnelStepView[];
  readonly total: boolean;
}

/** O que cada canal conhecido quer dizer, em uma linha (os links da seção 3 dos roteiros). */
const HINTS: Record<string, string> = {
  'tiktok / bio': 'Link da bio do TikTok',
  'instagram / bio': 'Link da bio do Instagram',
  'instagram / dm': 'Resposta no direct (comenta PALAVRA)',
  'facebook / grupo': 'Post em grupo de Facebook',
  'whatsapp / grupo': 'Grupo de WhatsApp',
  'youtube / descricao': 'Descrição do YouTube',
  'google / cpc': 'Google Ads',
  'google / organic': 'Busca do Google, sem link marcado',
};

function pct(n: number, of: number): number {
  return of > 0 ? Math.round((n * 100) / of) : 0;
}

export function funnelRow(row: AcquisitionFunnelRow, kind: 'channel' | 'code' | 'total'): FunnelRowView {
  const channel = row.source ? (row.medium ? `${row.source} / ${row.medium}` : row.source) : null;
  let name: string;
  let hint: string;
  if (kind === 'total') {
    name = 'Total';
    hint = 'Todas as empresas criadas no período';
  } else if (kind === 'code') {
    name = row.referralCode ?? '—';
    hint = 'Código de indicação';
  } else if (channel) {
    name = channel;
    hint = HINTS[channel] ?? (row.medium === 'referral' ? 'Link em outro site' : 'Link marcado');
  } else {
    name = 'Sem origem';
    hint = 'Sem link marcado nem site de origem';
  }
  const step = (key: FunnelStepView['key'], label: string, n: number): FunnelStepView => {
    const p = pct(n, row.companies);
    return { key, label, n, pct: p, pctLabel: row.companies > 0 ? `${p}%` : '—' };
  };
  return {
    key: `${kind}:${name}`,
    name,
    hint,
    companies: row.companies,
    steps: [
      step('vehicle', '1º carro', row.withVehicle),
      step('rental', '1º aluguel', row.withRental),
      step('paying', 'Pagantes', row.paying),
    ],
    total: kind === 'total',
  };
}

/**
 * "De onde vêm os clientes" na Visão geral (canvas "Rastreio de canal", CanalFunil, aprovado em
 * 27/11): logo abaixo do "Funil de assinatura", segue o período e o escopo da página. Ordem: mais
 * cadastros primeiro, "Sem origem" e o Total no fim; os códigos de indicação embaixo. Só mostra:
 * nenhuma ação na linha.
 */
@Component({
  selector: 'app-home-acquisition',
  imports: [PageCard, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-card title="De onde vêm os clientes">
      <div class="px-4 sm:px-6 pb-5 flex flex-col gap-3 min-w-0" data-acquisition-funnel>
        <p class="-mt-3 text-xs text-fg-subtle" data-testid="acq-subtitle">{{ subtitle() }}</p>
        @if (error(); as e) {
          <p class="text-sm text-fg-muted" data-testid="acq-error">{{ e }}</p>
        } @else if (!view()) {
          <div class="h-40 rounded-xl bg-surface-sunken dark:bg-placeholder-fill animate-pulse motion-reduce:animate-none"></div>
        } @else {
          @if (view(); as v) {
            <div class="hidden lg:grid grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))] gap-4 text-[11px] uppercase tracking-wide text-fg-subtle" aria-hidden="true">
              <span>Canal</span><span>Cadastros</span><span>1º carro</span><span>1º aluguel</span><span>Pagantes</span>
            </div>
            <ul class="flex flex-col gap-4 lg:gap-3" data-testid="acq-channels">
              @for (r of v.channels; track r.key) {
                <ng-container *ngTemplateOutlet="row; context: { $implicit: r }" />
              }
            </ul>
            @if (v.codes.length > 0) {
              <p class="mt-2 text-sm font-semibold text-fg-muted">Por código de indicação</p>
              <ul class="flex flex-col gap-4 lg:gap-3" data-testid="acq-codes">
                @for (r of v.codes; track r.key) {
                  <ng-container *ngTemplateOutlet="row; context: { $implicit: r }" />
                }
              </ul>
            }
            <p class="text-xs text-fg-subtle">
              Pagante = paga hoje um plano, a mesma conta do “Funil de assinatura”. Canal / meio vem do link
              marcado (ex.: tiktok / bio); sem link marcado, do site de onde a pessoa chegou (google / organic).
              “Sem origem” = entrou sem nenhum dos dois, ou antes do rastreio.
            </p>
          }
        }
      </div>
    </app-page-card>

    <ng-template #row let-r>
      <li
        class="grid grid-cols-2 gap-x-3 gap-y-2.5 lg:grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))] lg:gap-4 lg:items-center text-sm"
        [attr.data-acq-row]="r.name"
      >
        <span class="col-span-2 lg:col-span-1 flex flex-col min-w-0">
          <b class="font-semibold text-fg break-words" [class.text-fg-muted]="r.total">{{ r.name }}</b>
          <span class="text-xs text-fg-subtle">{{ r.hint }}</span>
        </span>
        <span class="flex flex-col">
          <span class="text-[11px] uppercase tracking-wide text-fg-subtle lg:hidden">Cadastros</span>
          <b class="text-lg font-bold tabular-nums text-fg" data-step="companies">{{ r.companies }}</b>
          <span class="text-xs text-fg-subtle">100%</span>
        </span>
        @for (s of r.steps; track s.key) {
          <span class="flex flex-col min-w-0">
            <span class="text-[11px] uppercase tracking-wide text-fg-subtle lg:hidden">{{ s.label }}</span>
            <b class="text-lg font-bold tabular-nums text-fg" [attr.data-step]="s.key">{{ s.n }}</b>
            <span class="text-xs text-fg-subtle" [attr.data-pct]="s.key">{{ s.pctLabel }}</span>
            <span class="mt-1 h-1.5 rounded-full bg-surface-sunken dark:bg-placeholder-fill overflow-hidden" aria-hidden="true">
              <span
                class="block h-full rounded-full bg-primary-500 transition-[width] duration-300 ease-[cubic-bezier(.32,.72,0,1)] motion-reduce:transition-none"
                [style.width.%]="s.pct"
              ></span>
            </span>
          </span>
        }
      </li>
    </ng-template>
  `,
})
export class HomeAcquisition {
  private readonly service = inject(AdminHomeService);
  private readonly apiErrors = inject(ApiErrorService);

  /** O período da página; `null` até o seletor emitir o inicial. */
  readonly range = input<AdminHomeRange | null>(null);
  readonly includeInternal = input(false);

  private readonly data = signal<{ key: string; res: AcquisitionFunnel } | null>(null);
  protected readonly error = signal<string | null>(null);

  private readonly key = computed(() => {
    const r = this.range();
    return r ? `${r.from}|${r.to}|${this.includeInternal()}` : null;
  });

  /** Só a resposta do período na tela: um número de um intervalo nunca aparece sob outro. */
  private readonly funnel = computed(() => {
    const d = this.data();
    return d && d.key === this.key() ? d.res : null;
  });

  protected readonly view = computed(() => {
    const f = this.funnel();
    if (!f) return null;
    const known = f.channels.filter((c) => c.source !== null);
    const unknown = f.channels.filter((c) => c.source === null);
    return {
      channels: [
        ...known.map((c) => funnelRow(c, 'channel')),
        ...unknown.map((c) => funnelRow(c, 'channel')),
        funnelRow(f.total, 'total'),
      ],
      codes: f.referralCodes.map((c) => funnelRow(c, 'code')),
    };
  });

  protected readonly subtitle = computed(() => {
    const f = this.funnel();
    const cohort = f ? `Empresas criadas de ${dayLabel(f.from)} a ${dayLabel(f.to)}` : 'Empresas criadas no período';
    return `${cohort} · cada canal do cadastro ao pagante`;
  });

  constructor() {
    toObservable(this.key)
      .pipe(
        filter((k): k is string => k !== null),
        switchMap((key) => {
          this.error.set(null);
          const range = this.range()!;
          return this.service.acquisitionFunnel(range, this.includeInternal()).pipe(
            map((res) => ({ key, res, failure: null as unknown })),
            catchError((failure: unknown) => of({ key, res: null, failure })),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe(({ key, res, failure }) => {
        if (res) {
          this.data.set({ key, res });
          return;
        }
        this.apiErrors.claim(failure);
        this.error.set('Não foi possível carregar a origem dos cadastros.');
      });
  }
}
