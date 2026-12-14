import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { filter } from 'rxjs';
import { ListChevron, ListRow } from '../../../components/core/list-group/list-group';
import { PageCard } from '../../../components/core/page-card/page-card';
import { FineLookupNowRunner } from '../../../services/fine-lookup-now-runner.service';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { SessionService } from '../../../services/session.service';
import {
  FINES_LOOKUP_BUSY,
  FINES_LOOKUP_IN_PROGRESS,
  FINES_LOOKUP_PENDING,
  FINES_LOOKUP_PROVIDER_UNAVAILABLE,
  FINES_MANUAL_UNAVAILABLE,
  FineLookupUsage,
  FineLookupVehicleStatus,
} from '../../../types/fine-lookup.types';
import { FINES_LOOKUP_DISABLED } from '../../../types/fine-lookup-settings.types';
import { brlFromCents } from '../../../utils/fine-display';
import { ADVANCED_QUERY } from './fine-lookup-copy';
import { FineLookupLimitHit, FineLookupNowSheet } from './fine-lookup-now-sheet';
import { limitSentence, vehicleLastLine } from './fine-lookup-usage-copy';

/** Bloqueios que não são limite do mês: uma frase curta no vocabulário do dono. */
const BLOCKED_TEXT: Record<string, string> = {
  [FINES_MANUAL_UNAVAILABLE]: 'Disponível com a assinatura mensal no cartão em dia.',
  [FINES_LOOKUP_PROVIDER_UNAVAILABLE]: 'O sistema nacional está fora do ar agora. Tente de novo amanhã.',
  [FINES_LOOKUP_PENDING]: 'Já tem uma busca deste carro esperando resposta.',
  [FINES_LOOKUP_IN_PROGRESS]: 'A busca deste carro já está em andamento.',
  [FINES_LOOKUP_BUSY]: 'Muitas buscas agora. Tente de novo em instantes.',
};

/**
 * FEAT-0617 — cartão "Busca deste carro" nas multas do carro (Veículo › Histórico › Multas;
 * canvas Fase 2, pranchas 11, 13, 15 e 18): última conferência e próxima, e o "Buscar agora"
 * com o preço. O limite por carro não aparece antes; quando chega, uma frase só com o dia em
 * que volta. Dono e gerente buscam; só o dono muda o limite de gasto (em Avançado, na página
 * Multas). Carro sem RENAVAM não é conferido: a linha leva à edição do cadastro.
 *
 * Leitura que falha, ou busca desligada na plataforma, esconde o cartão: a lista segue.
 */
@Component({
  selector: 'app-vehicle-fine-lookup-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageCard, ListRow, ListChevron, RouterLink, FineLookupNowSheet],
  host: { class: 'block empty:hidden' },
  styles: `
    [appListRow] .t small { font-size: 14px; }
  `,
  template: `
    @if (visible(); as st) {
      <app-page-card title="Busca deste carro" data-vehicle-lookup-card>
        <div class="pb-2">
          @if (!st.queryable) {
            <a appListRow [routerLink]="['/veiculos', vehicleId(), 'editar']" data-vehicle-lookup-renavam>
              <span class="tile alert" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/></svg></span>
              <span class="t">
                <b>Este carro não é conferido</b>
                <small>Falta o RENAVAM. Toque para completar o cadastro.</small>
              </span>
              <app-list-chevron />
            </a>
            <div appListRow locked data-vehicle-lookup-now>
              <span class="tile" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg></span>
              <span class="t">
                <b>Buscar agora</b>
                <small>Disponível depois de cadastrar o RENAVAM</small>
              </span>
            </div>
          } @else {
            @if (lastLine(); as line) {
              <div appListRow data-vehicle-lookup-last>
                <span class="tile" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg></span>
                <span class="t">
                  <b>{{ line.title }}</b>
                  <small>{{ line.detail }}</small>
                </span>
              </div>
            }

            @if (blockedText(); as text) {
              <div appListRow locked data-vehicle-lookup-now>
                <span class="tile" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg></span>
                <span class="t">
                  <b>Buscar agora</b>
                  <small data-vehicle-lookup-blocked>{{ text }}</small>
                </span>
              </div>
              @if (showChangeCap()) {
                <a appListRow routerLink="/multas" [queryParams]="advancedQuery" data-vehicle-lookup-change-cap>
                  <span class="tile" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/></svg></span>
                  <span class="t">
                    <b>Mudar o limite</b>
                    <small>Fica em Avançado, na página Multas</small>
                  </span>
                  <app-list-chevron />
                </a>
              }
            } @else {
              <button appListRow type="button" data-vehicle-lookup-now aria-haspopup="dialog" (click)="sheetOpen.set(true)">
                <span class="tile tint" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg></span>
                <span class="t">
                  <b>Buscar agora</b>
                  <small>Busca na hora, sem esperar a próxima</small>
                </span>
                <span class="text-[15px] font-semibold text-fg tabular-nums whitespace-nowrap">{{ price() }}</span>
              </button>
            }
          }
        </div>
      </app-page-card>

      @if (sheetOpen()) {
        <app-fine-lookup-now-sheet
          [vehicleId]="vehicleId()"
          [plate]="plate()"
          [priceCents]="st.priceCents"
          [usage]="usage()"
          (limited)="onLimited($event)"
          (closed)="sheetOpen.set(false)"
        />
      }
    }
  `,
})
export class VehicleFineLookupCard {
  private readonly service = inject(FineLookupService);
  private readonly runner = inject(FineLookupNowRunner);
  private readonly session = inject(SessionService);
  private readonly destroyRef = inject(DestroyRef);

  readonly vehicleId = input.required<string>();
  readonly plate = input.required<string>();
  /** Uma busca trouxe resultado: a lista do carro relê. */
  readonly searched = output<void>();

  protected readonly status = signal<FineLookupVehicleStatus | null>(null);
  protected readonly usage = signal<FineLookupUsage | null>(null);
  protected readonly sheetOpen = signal(false);
  /** O 400 de limite chegou antes de o GET do carro saber: vale este até a próxima leitura. */
  private readonly limitHit = signal<FineLookupLimitHit | null>(null);

  private readonly isOwner = this.session.getCompanyRoleFromToken() === 'OWNER';
  protected readonly advancedQuery = ADVANCED_QUERY;

  protected readonly visible = computed(() => {
    const st = this.status();
    const u = this.usage();
    if (!st || st.blockedReason === FINES_LOOKUP_DISABLED || (u && !u.lookupEnabled)) return null;
    return st;
  });

  protected readonly lastLine = computed(() =>
    vehicleLastLine(this.status()?.lastRun ?? null, this.usage()?.nextPassAt ?? null),
  );

  protected readonly price = computed(() => brlFromCents(this.status()?.priceCents));

  private readonly limit = computed<FineLookupLimitHit | null>(() => {
    const hit = this.limitHit();
    if (hit) return hit;
    const st = this.status();
    return st?.limitReason ? { reason: st.limitReason, availableOn: st.limitAvailableOn } : null;
  });

  protected readonly blockedText = computed(() => {
    const st = this.status();
    if (!st) return null;
    const limit = this.limit();
    if (limit) return limitSentence(limit.reason, limit.availableOn, this.usage()?.month ?? null, this.isOwner);
    if (st.canLookupNow) return null;
    return (st.blockedReason && BLOCKED_TEXT[st.blockedReason]) || 'O Buscar agora não está disponível agora.';
  });

  protected readonly showChangeCap = computed(() => this.isOwner && this.limit()?.reason === 'SPEND');

  constructor() {
    // A busca segue depois de a folha fechar ("Pode fechar"): o fim dela relê o card e a lista.
    this.runner.settled
      .pipe(
        filter((s) => s.vehicleId === this.vehicleId()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((settled) => this.onSettled(settled.result !== null));
    effect(() => {
      const id = this.vehicleId();
      untracked(() => {
        // Trocou de carro: a frase de limite e a folha eram do carro anterior.
        this.limitHit.set(null);
        this.sheetOpen.set(false);
        this.load(id);
      });
    });
  }

  private onSettled(answered: boolean): void {
    if (answered) this.searched.emit();
    this.load(this.vehicleId());
  }

  /** A releitura vem do fim da busca (`settled`); aqui só a frase, até o GET saber. */
  protected onLimited(hit: FineLookupLimitHit): void {
    this.limitHit.set(hit);
  }

  private load(vehicleId: string): void {
    if (!vehicleId) return;
    this.service
      .vehicle(vehicleId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (st) => {
          // O GET já sabe do limite (FEAT-0629): a data dele vence a do 400 sem FEAT-0641.
          if (st.limitReason) this.limitHit.set(null);
          this.status.set(st);
        },
        error: () => this.status.set(null),
      });
    this.service
      .usage()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (u) => this.usage.set(u), error: () => this.usage.set(null) });
  }
}
