import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Observable, catchError, debounceTime, map, of, startWith, switchMap } from 'rxjs';

import { ApiErrorService } from '../../../services/api-error.service';
import type { ProviderBalanceTopupPreview } from '../../../types/admin-fines-pricing.types';
import { FinesPricingService } from './fines-pricing.service';
import { brl } from './fines-pricing-view';

/** Espera da digitação antes de pedir a simulação ao servidor. */
export const TOPUP_PREVIEW_DEBOUNCE_MS = 400;

type PreviewState =
  | { readonly kind: 'empty' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'error' }
  | { readonly kind: 'content'; readonly value: ProviderBalanceTopupPreview };

/**
 * Simulador da recarga da Direct Data, dentro de "Registrar recarga" (canvas
 * AdminSaldoDirectData; dono, 18/12: "faz com o saldo junto"). A conta é do servidor
 * (`POST /directd-balance/topups/preview`); aqui só se mostra o saldo antes e depois. Sem valor
 * válido não pergunta nada; a resposta de um valor velho é descartada (`switchMap`).
 */
@Component({
  selector: 'app-direct-data-topup-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div aria-live="polite" data-dd-topup-preview>
      @switch (state().kind) {
        @case ('loading') {
          <p class="text-sm text-fg-muted" data-dd-preview-loading>Calculando o saldo…</p>
        }
        @case ('error') {
          <p class="text-sm text-fg-muted" data-dd-preview-error>
            Simulação indisponível. Dá para registrar mesmo assim.
          </p>
        }
        @case ('content') {
          <p class="text-sm leading-relaxed text-fg-body" data-dd-preview>
            O saldo estimado passa de
            <b class="font-semibold text-fg tabular-nums" data-dd-preview-before>{{ before() }}</b>
            a
            <b class="font-semibold text-fg tabular-nums" data-dd-preview-after>{{ after() }}</b>.
          </p>
        }
      }
    </div>
  `,
})
export class DirectDataTopupPreview {
  private readonly service = inject(FinesPricingService);
  private readonly apiErrors = inject(ApiErrorService);

  /** O valor digitado já em centavos (parser do app); `null` ou ≤ 0 = sem simulação. */
  readonly amountCents = input<number | null>(null);

  protected readonly state = signal<PreviewState>({ kind: 'empty' });

  protected readonly before = computed(() => {
    const s = this.state();
    return s.kind === 'content' ? brl(s.value.balanceBeforeCents) : '';
  });
  protected readonly after = computed(() => {
    const s = this.state();
    return s.kind === 'content' ? brl(s.value.balanceAfterCents) : '';
  });

  constructor() {
    toObservable(this.amountCents)
      .pipe(
        debounceTime(TOPUP_PREVIEW_DEBOUNCE_MS),
        switchMap((cents): Observable<PreviewState> => {
          if (cents === null || cents <= 0) return of({ kind: 'empty' });
          return this.service.previewTopUp({ amountCents: cents }).pipe(
            map((value): PreviewState => ({ kind: 'content', value })),
            catchError((err: unknown) => {
              // A simulação é dona do erro: a frase fica na folha, sem toast por cima.
              this.apiErrors.claim(err);
              return of<PreviewState>({ kind: 'error' });
            }),
            startWith<PreviewState>({ kind: 'loading' }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((s) => this.state.set(s));
  }
}
