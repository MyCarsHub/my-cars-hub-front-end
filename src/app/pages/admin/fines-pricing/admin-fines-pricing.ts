import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Observable, catchError, debounceTime, map, of, switchMap } from 'rxjs';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { KpiCard } from '../../../components/kpi-card/kpi-card';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import type {
  FineLookupPricing,
  FineLookupPricingChange,
  FineLookupPricingPreview,
  FineLookupPricingRequest,
} from '../../../types/admin-fines-pricing.types';
import { applyPtBrMoneyMask } from '../../../utils/ptbr-money-mask';
import { parsePtBrMoneyCents } from '../../../utils/ptbr-number';
import { DirectDataBalanceCard } from './direct-data-balance-card';
import { FinesPricingConfirmSheet } from './fines-pricing-confirm-sheet';
import { FinesPricingService } from './fines-pricing.service';
import {
  brl,
  changeLines,
  dayMonth,
  dayMonthYear,
  draftFrom,
  editableBase,
  frequencyWord,
  historyRows,
  isChanged,
  requestFrom,
  savedText,
  scheduledText,
  sourceFields,
  type PricingDraft,
} from './fines-pricing-view';

/** Espera da digitação antes de pedir a prévia ao servidor. */
export const PREVIEW_DEBOUNCE_MS = 400;
const HISTORY_LIMIT = 50;

interface PreviewReply {
  readonly req: FineLookupPricingRequest | null;
  readonly preview: FineLookupPricingPreview | null;
  /** `/preview` respondeu erro: a tela diz "Prévia indisponível" e o salvar continua livre. */
  readonly failed: boolean;
}

const sameRequest = (
  a: FineLookupPricingRequest | null,
  b: FineLookupPricingRequest | null,
): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Admin → Dinheiro → Preço da busca de multas (FEAT-0686 + saldo FEAT-0680). Canvas aprovado:
 * PrecoMultasAdmin.dc.html. A tela não faz conta de dinheiro: os campos são texto pt-BR, a prévia
 * vem de `POST /preview` (com espera e descarte de resposta velha) e o salvar agenda a mudança
 * para a data que o servidor devolve (aviso de 30 dias às locadoras). Ler pede `ver`; editar pede `custo.gerir`.
 */
@Component({
  selector: 'app-admin-fines-pricing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DefaultPageLayout,
    KpiCard,
    AlertBanner,
    StatusChip,
    DirectDataBalanceCard,
    FinesPricingConfirmSheet,
  ],
  templateUrl: './admin-fines-pricing.html',
})
export class AdminFinesPricing implements OnInit {
  private readonly service = inject(FinesPricingService);
  private readonly caps = inject(AdminCapabilitiesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notify = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly canManage = computed(() => this.caps.can('custo.gerir'));
  protected readonly brl = brl;

  protected readonly pricing = signal<FineLookupPricing | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly draft = signal<PricingDraft>({ margin: '', sources: [] });

  protected readonly history = signal<FineLookupPricingChange[]>([]);
  protected readonly historyLoading = signal(true);
  protected readonly historyError = signal<string | null>(null);

  protected readonly preview = signal<FineLookupPricingPreview | null>(null);
  protected readonly previewFailed = signal(false);
  protected readonly confirmOpen = signal(false);
  protected readonly saving = signal(false);

  private readonly base = computed(() => {
    const p = this.pricing();
    return p ? editableBase(p) : null;
  });
  protected readonly fields = computed(() => {
    const b = this.base();
    return b ? sourceFields(b, this.draft()) : [];
  });
  protected readonly marginError = computed(
    () => parsePtBrMoneyCents(this.draft().margin).scaled === null,
  );
  protected readonly request = computed(() => {
    const b = this.base();
    return b ? requestFrom(b, this.draft()) : null;
  });
  protected readonly changed = computed(() => {
    const b = this.base();
    return b ? isChanged(b, this.request()) : false;
  });
  protected readonly canSave = computed(() => this.canManage() && this.changed() && !this.saving());
  protected readonly scheduled = computed(() => {
    const p = this.pricing();
    return p ? scheduledText(p) : null;
  });
  /** Com preço agendado, os campos mostram o do próximo mês: o título diz de quando ele vale. */
  private readonly scheduledFrom = computed(() => {
    const s = this.pricing()?.scheduled;
    return s ? dayMonth(s.effectiveFrom) : null;
  });
  protected readonly sourcesTitle = computed(() => {
    const from = this.scheduledFrom();
    return from ? `Valendo a partir de ${from}` : 'Fontes';
  });
  protected readonly marginHint = computed(() => {
    const from = this.scheduledFrom();
    return from ? `Por consulta, por veículo · a partir de ${from}` : 'Por consulta, por veículo';
  });
  /**
   * "Custo das fontes": o da base que os campos mostram; com mudança e prévia, o proposto. Nos dois
   * casos a soma é do servidor.
   */
  protected readonly sourcesCost = computed(() => {
    const p = this.preview();
    if (this.changed() && p) return brl(p.proposed.sourcesCostCents);
    const b = this.base();
    return b ? brl(b.sourcesCostCents) : null;
  });
  protected readonly historyList = computed(() => historyRows(this.history(), this.pricing()));
  protected readonly confirmLines = computed(() => {
    const b = this.base();
    const r = this.request();
    return b && r ? changeLines(b, r) : [];
  });
  protected readonly previewView = computed(() => {
    const p = this.preview();
    if (!p) return null;
    return {
      unit: brl(p.proposed.unitCents),
      from: dayMonthYear(p.proposed.effectiveFrom),
      unitChange: `${brl(p.unitCentsBefore)} → ${brl(p.proposed.unitCents)}`,
      exampleLabel: `Exemplo: ${p.example.vehicles} carros, busca ${frequencyWord(p.example.frequency)}`,
      monthly: `${brl(p.example.monthlyCents)} por mês`,
      monthlyBefore: `${brl(p.example.monthlyCentsBefore)} por mês`,
    };
  });

  constructor() {
    // Prévia: só com mudança válida; switchMap cancela a anterior e a resposta que chega para um
    // rascunho que já mudou é descartada.
    toObservable(this.request)
      .pipe(
        debounceTime(PREVIEW_DEBOUNCE_MS),
        switchMap((req): Observable<PreviewReply> => {
          if (req === null || !this.changed()) return of({ req, preview: null, failed: false });
          return this.service.preview(req).pipe(
            map((preview): PreviewReply => ({ req, preview, failed: false })),
            catchError((err: unknown) => {
              this.apiErrors.claim(err);
              return of<PreviewReply>({ req, preview: null, failed: true });
            }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe(({ req, preview, failed }) => {
        if (!sameRequest(req, this.request())) return;
        this.preview.set(preview);
        this.previewFailed.set(failed);
      });
  }

  ngOnInit(): void {
    this.load();
    this.loadHistory();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.service
      .pricing()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => this.apply(p),
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.error.set('Nada foi alterado. Confira a conexão e tente de novo.');
          this.loading.set(false);
        },
      });
  }

  loadHistory(): void {
    this.historyLoading.set(true);
    this.historyError.set(null);
    this.service
      .history(HISTORY_LIMIT)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => {
          this.history.set(rows);
          this.historyLoading.set(false);
        },
        error: (err: unknown) => {
          this.historyError.set(
            this.apiErrors.messageFor(err, 'Não deu para carregar o histórico.'),
          );
          this.historyLoading.set(false);
        },
      });
  }

  protected onMargin(event: Event): void {
    if (!this.canManage()) return;
    const value = applyPtBrMoneyMask(event, this.draft().margin).value;
    this.draft.update((d) => ({ ...d, margin: value }));
  }

  protected onSource(code: string, event: Event): void {
    if (!this.canManage()) return;
    const previous = this.draft().sources.find((s) => s.code === code)?.text ?? '';
    const value = applyPtBrMoneyMask(event, previous).value;
    this.draft.update((d) => ({
      ...d,
      sources: d.sources.map((s) => (s.code === code ? { ...s, text: value } : s)),
    }));
  }

  protected askSave(): void {
    if (this.canSave()) this.confirmOpen.set(true);
  }

  protected confirmSave(): void {
    const req = this.request();
    if (!req || !this.canSave()) return;
    this.saving.set(true);
    this.service
      .save(req)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => {
          this.saving.set(false);
          this.confirmOpen.set(false);
          this.apply(p);
          this.notify.success(savedText(p));
          this.loadHistory();
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.notify.error(
            this.apiErrors.messageFor(err, 'Não deu para salvar os preços. Tente de novo.'),
          );
        },
      });
  }

  private apply(p: FineLookupPricing): void {
    this.pricing.set(p);
    this.draft.set(draftFrom(editableBase(p)));
    this.preview.set(null);
    this.previewFailed.set(false);
    this.loading.set(false);
  }
}
