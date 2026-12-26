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
import { Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';
import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { AccessService } from '../../../services/access.service';
import { ACTION_ACCESS } from '../../../services/action-access';
import { FineLookupNowRunner } from '../../../services/fine-lookup-now-runner.service';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { recordRights } from '../../../services/record-rights';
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
import { UiNext } from '../../../services/ui-next.service';
import { FINES_LOOKUP_DISABLED } from '../../../types/fine-lookup-settings.types';
import { brlFromCents } from '../../../utils/fine-display';
import { ADVANCED_QUERY } from './fine-lookup-copy';
import { FineLookupLimitHit, FineLookupNowSheet } from './fine-lookup-now-sheet';
import { FineLookupRowCard, LOOKUP_NOW_LOOK, LOOKUP_TEXT_LINK } from './fine-lookup-row-card';
import { limitSentence, vehicleSummaryLine, vehicleSummaryText } from './fine-lookup-usage-copy';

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
 * que volta. Dono e gerente buscam; só o dono muda o limite de gasto (em "Configurar", na página
 * Multas). Carro sem RENAVAM não é conferido: a linha leva à edição do cadastro.
 *
 * FEAT-0652 — no formato do cartão de linha de Vistorias (canvas "Padrão Vistorias (14/12)",
 * prancha 20): uma linha de resumo e um botão outline "Buscar agora · <preço do servidor>" que
 * abre a mesma confirmação de antes. Bloqueio e falta de RENAVAM viram uma frase e um link.
 *
 * Leitura que falha, ou busca desligada na plataforma, esconde o cartão: a lista segue.
 */
@Component({
  selector: 'app-vehicle-fine-lookup-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, FineLookupRowCard, Icon, RouterLink, FineLookupNowSheet],
  host: { class: 'block empty:hidden' },
  template: `
    @if (visible(); as st) {
      <app-fine-lookup-row-card
        title="Busca deste carro"
        headingId="vehicle-fine-lookup-card-title"
        [active]="st.queryable && !blockedText()"
        data-vehicle-lookup-card
      >
        <svg cardIcon xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" />
        </svg>

        @if (!st.queryable) {
          <p data-vehicle-lookup-now class="text-sm text-fg-muted leading-relaxed">
            Este carro não é conferido: falta o RENAVAM.
            @if (pays()) { O Buscar agora fica disponível depois de cadastrar o RENAVAM. }
          </p>
          @if (vehicles.change()) {
            <p>
              <a [routerLink]="['/veiculos', vehicleId(), 'editar']" data-vehicle-lookup-renavam [class]="textLink"
              >Completar o cadastro</a>
            </p>
          }
        } @else {
          <p data-vehicle-lookup-last class="text-sm text-fg-muted leading-relaxed">{{ summary() }}</p>
          @if (!pays()) {
          } @else if (blockedText(); as text) {
            <p class="text-sm text-fg-muted leading-relaxed">Buscar agora: <span data-vehicle-lookup-blocked>{{ text }}</span></p>
            @if (showChangeCap()) {
              <p>
                <a routerLink="/multas" [queryParams]="advancedQuery" data-vehicle-lookup-change-cap [class]="textLink"
                >Mudar o limite</a>
              </p>
            }
          } @else if (!next()) {
            <button
              cardAction
              type="button"
              data-vehicle-lookup-now
              aria-haspopup="dialog"
              [class]="nowButton"
              (click)="sheetOpen.set(true)"
            >Buscar agora · {{ price() }} por veículo</button>
          }
        }
        @if (next() && pays() && st.queryable && !blockedText()) {
          <button cardAction type="button" appButton="positive" class="w-full shrink-0 @min-[592px]:w-auto" data-vehicle-lookup-now
            aria-haspopup="dialog" (click)="sheetOpen.set(true)"><app-icon name="search" /> Buscar agora, {{ price() }}</button>
        }
      </app-fine-lookup-row-card>

      @if (sheetOpen()) {
        <app-fine-lookup-now-sheet
          [vehicleId]="vehicleId()"
          [plate]="plate()"
          [priceCents]="st.priceCents"
          [usage]="usage()"
          [isOwner]="isOwner"
          (limited)="onLimited($event)"
          (raiseLimit)="raiseLimit()"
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
  private readonly router = inject(Router);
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

  protected readonly isOwner = this.session.getCompanyRoleFromToken() === 'OWNER';
  private readonly access = inject(AccessService);
  /** Cada busca é paga: na equipe, sem essa permissão o cartão só conta o que já foi conferido. */
  protected readonly pays = computed(() => this.access.meets(ACTION_ACCESS.fineLookup));
  protected readonly vehicles = recordRights('VEHICLES');
  protected readonly advancedQuery = ADVANCED_QUERY;
  /** Canvas "Multas: redesenho (15/12)": o "Buscar agora" é verde sólido, como o da frota. */
  protected readonly nowButton = `${LOOKUP_NOW_LOOK} w-full @min-[592px]:w-auto`;
  protected readonly textLink = LOOKUP_TEXT_LINK;

  protected readonly visible = computed(() => {
    const st = this.status();
    const u = this.usage();
    if (!st || st.blockedReason === FINES_LOOKUP_DISABLED || (u && !u.lookupEnabled)) return null;
    return st;
  });

  protected readonly next = inject(UiNext).on;

  protected readonly summary = computed(() => {
    const run = this.status()?.lastRun ?? null;
    const nextPass = this.usage()?.nextPassAt ?? null;
    return this.next() ? vehicleSummaryText(run, nextPass) : vehicleSummaryLine(run, nextPass);
  });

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

  /** "Aumentar o limite" da folha: a página Multas abre "Configurar" no limite (como "Mudar o limite"). */
  protected raiseLimit(): void {
    void this.router.navigate(['/multas'], { queryParams: ADVANCED_QUERY });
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
