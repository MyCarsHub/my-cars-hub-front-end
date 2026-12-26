import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { AccessService } from '../../../services/access.service';
import { ACTION_ACCESS } from '../../../services/action-access';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { FineLookupNowRunner } from '../../../services/fine-lookup-now-runner.service';
import { FineLookupBatchRunner } from '../../../services/fine-lookup-batch-runner.service';
import { ImpersonationService } from '../../../services/impersonation.service';
import { NotificationService } from '../../../services/notification.service';
import { NotificationFeedService } from '../../../services/notification-feed.service';
import { SessionService } from '../../../services/session.service';
import { UiNext } from '../../../services/ui-next.service';
import { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { FineLookupUsage } from '../../../types/fine-lookup.types';
import { missingRenavam } from '../../../types/fine-lookup-pending-fields';
import { carsLabel, foundText } from './fine-lookup-batch-plan';
import { LookupNowClosed, LookupNowStep } from './fine-lookup-now-modal';

/** `turn-on` quem desenha é o bloco da página Multas (`FineLookupBlock`), não `app-fine-lookup-sheets`. */
export type FineLookupSheetKind = 'frequency' | 'usage' | 'renavam' | 'now' | 'turn-on';

/**
 * A busca de multas da empresa e as folhas dela (configurar, uso do mês, "Buscar agora" e
 * RENAVAM), num lugar só: o cartão da página Multas (`FineLookupCard`) e a página do Buscador
 * nas Integrações (FEAT-0678) usam o mesmo controle. Provido no componente que o usa; as folhas
 * saem de `<app-fine-lookup-sheets />`.
 */
@Injectable()
export class FineLookupSheetsController {
  private readonly settingsService = inject(FineLookupSettingsService);
  private readonly lookupService = inject(FineLookupService);
  private readonly runner = inject(FineLookupNowRunner);
  readonly batchRunner = inject(FineLookupBatchRunner);
  private readonly toasts = inject(NotificationService);
  private readonly feed = inject(NotificationFeedService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly access = inject(AccessService);

  /** `undefined` = lendo; `null` = a leitura falhou. */
  readonly settings = signal<FineLookupSettings | null | undefined>(undefined);
  readonly usage = signal<FineLookupUsage | null>(null);
  readonly sheet = signal<FineLookupSheetKind | null>(null);
  /** Em que passo o modal "Buscar agora" abre: escolher, ou o progresso de um lote em voo. */
  readonly nowStart = signal<LookupNowStep>('pick');
  readonly startAdvanced = signal(false);
  /** A folha que abre quando a atual terminar de fechar (uso ↔ "Configurar" no limite). */
  private readonly pending = signal<'usage' | 'advanced' | null>(null);

  /** Frase do toast depois de salvar; quem usa pode trocar. */
  savedToast = 'Busca de multas atualizada.';

  /** Um lote terminou: quem usa relê o que depende das multas. */
  readonly batchFinished = new Subject<void>();

  /** "Ver como" do admin: a busca é paga pela plataforma e não usa o limite da locadora. */
  readonly platformPaid = inject(ImpersonationService).active;

  private readonly owner = inject(SessionService).getCompanyRoleFromToken() === 'OWNER';
  private readonly newLook = inject(UiNext).on;

  /**
   * Só o dono grava (o backend devolve 403 aos outros); o gerente lê. A sessão de suporte se
   * apresenta como dona, mas não é ela quem assume uma cobrança: no visual novo, só lê.
   */
  readonly canEdit = computed(() => this.owner && !(this.newLook() && this.platformPaid()));

  /** Cada busca é paga: na equipe, só quem recebeu essa permissão busca e vê preço, gasto e limite. */
  private readonly paysLookup = computed(() => this.access.meets(ACTION_ACCESS.fineLookup));

  /** "Buscar agora": a mesma regra do botão do carro, com o extra disponível no billing. */
  readonly canLookupNow = computed(() => {
    const u = this.usage();
    return !!u && u.lookupEnabled && u.manualAvailable && this.paysLookup();
  });

  /** "Ver buscas do mês" é a folha do gasto. */
  readonly seesSpending = computed(() => !!this.usage() && this.paysLookup());

  readonly missingIds = computed(() => missingRenavam(this.settings())?.ids ?? null);

  /** FEAT-0625 — carros ativos sem RENAVAM; sem nenhum, ou sem o campo no ar, nada. */
  readonly missingRenavam = computed(() => {
    const miss = missingRenavam(this.settings());
    if (!miss || miss.count <= 0) return null;
    const title = miss.count === 1 ? '1 carro sem RENAVAM' : `${miss.count} carros sem RENAVAM`;
    // Completar é corrigir o carro; para quem não corrige, fica só a frase.
    return { title, ids: this.fixesCars() ? miss.ids : [] };
  });
  readonly fixesCars = computed(() => this.access.canChange('VEHICLES'));

  /** "Buscando 4 carros: 2 de 4 prontos · Ver" com a folha de progresso fechada. */
  readonly batchLine = computed(() => {
    const b = this.batchRunner.batch();
    if (!b || this.sheet() === 'now') return null;
    const n = this.batchRunner.status()?.total ?? b.cars.length;
    if (this.batchRunner.done()) {
      const found = this.batchRunner.status()?.newFines ?? 0;
      return `Busca de ${carsLabel(n)} concluída: ${foundText(found).toLowerCase()} · Ver`;
    }
    return `Buscando ${carsLabel(n)}: ${this.batchRunner.settledCount()} de ${n} prontos · Ver`;
  });

  constructor() {
    // A busca segue depois de a folha fechar: o fim dela relê o gasto do mês.
    this.runner.settled.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.loadUsage());
    this.batchRunner.finished.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.loadUsage();
      this.batchFinished.next();
      // O fim avisa pelo sino (multa achada vira notificação no servidor): relê o contador já.
      this.feed.refreshUnreadCount().subscribe({ error: () => void 0 });
    });
  }

  /** Lê a configuração e o uso do mês; `onSettings` roda com a configuração lida. */
  load(onSettings?: (s: FineLookupSettings) => void): void {
    this.settings.set(undefined);
    this.settingsService
      .get()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.settings.set(s);
          onSettings?.(s);
        },
        error: () => this.settings.set(null),
      });
    this.loadUsage();
  }

  loadUsage(): void {
    this.lookupService
      .usage()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (u) => this.usage.set(u), error: () => this.usage.set(null) });
  }

  openFrequency(advanced: boolean): void {
    this.startAdvanced.set(advanced);
    this.sheet.set('frequency');
  }

  /** Escolher e confirmar antes de ligar: nada é pedido ao servidor ao abrir. */
  openTurnOn(): void {
    this.sheet.set('turn-on');
  }

  openUsage(): void {
    this.sheet.set('usage');
  }

  /** Com um lote em andamento, "Buscar agora" mostra o lote em vez de abrir outro. */
  openLookupNow(): void {
    this.nowStart.set(this.batchRunner.running() ? 'progress' : 'pick');
    this.sheet.set('now');
  }

  /** "Buscando 4 carros · Ver": o modal abre direto no passo 3. */
  openProgress(): void {
    this.nowStart.set('progress');
    this.sheet.set('now');
  }

  /** Com um carro só, completar abre direto a edição dele. */
  completeRenavam(ids: readonly string[]): void {
    if (ids.length === 1) {
      void this.router.navigate(['/veiculos', ids[0], 'editar']);
      return;
    }
    this.sheet.set('renavam');
  }

  requestUsage(): void {
    this.pending.set('usage');
  }

  requestAdvanced(): void {
    this.pending.set('advanced');
  }

  closeSheet(): void {
    this.sheet.set(null);
  }

  onSheetClosed(): void {
    const next = this.pending();
    this.pending.set(null);
    this.sheet.set(null);
    if (next === 'usage') this.sheet.set('usage');
    else if (next === 'advanced') this.openFrequency(true);
  }

  /**
   * O modal fechou. Lote terminado e visto: some do cartão e da sessão (em voo ou com erro, a
   * linha fica). "Aumentar o limite": abre a configuração já no limite.
   */
  onNowClosed(ev: LookupNowClosed): void {
    if (ev.step === 'progress' && this.batchRunner.done()) this.batchRunner.clear();
    this.sheet.set(null);
    if (ev.raiseLimit) this.openFrequency(true);
  }

  /** A folha fecha sozinha, com a animação. O limite novo vale para o gasto do mês: relê o uso. */
  onSaved(next: FineLookupSettings): void {
    this.settings.set(next);
    this.toasts.success(this.savedToast);
    this.loadUsage();
  }

  /** Ligou pela folha de ligar, que tem a própria cena de sucesso: sem toast. */
  onTurnedOn(next: FineLookupSettings): void {
    this.settings.set(next);
    this.loadUsage();
  }

  onRefreshed(next: FineLookupSettings): void {
    this.settings.set(next);
  }
}
