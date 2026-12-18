import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { FineLookupUsage } from '../../../types/fine-lookup.types';
import {
  finderActive,
  finderChip,
  finderScheduleLine,
  finesFoundLabel,
  lookupsLabel,
  spendFact,
} from './fines-finder.view';

/** O cartão do Buscador na vitrine. `hidden`: busca desligada na plataforma ou leitura que falhou. */
export type FinesFinderCard =
  | { kind: 'loading' }
  | { kind: 'hidden' }
  | {
      kind: 'card';
      active: boolean;
      chip: string;
      line: string;
      fines: { count: number; label: string } | null;
      lookups: string | null;
      spend: { spent: string; cap: string } | null;
    };

/**
 * FEAT-0678 — dados do cartão "Buscador de multas" da vitrine, fora do `IntegrationsHub` para a
 * página não crescer. Provido no componente: lê a configuração e o uso do mês ao nascer. Decisão
 * do dono (14/12): com a busca desligada na plataforma o cartão some.
 */
@Injectable()
export class FinesFinderCardState {
  private readonly settingsService = inject(FineLookupSettingsService);
  private readonly lookupService = inject(FineLookupService);
  private readonly destroyRef = inject(DestroyRef);

  /** `undefined` = ainda lendo; `null` = falhou. */
  private readonly settings = signal<FineLookupSettings | null | undefined>(undefined);
  private readonly usage = signal<FineLookupUsage | null>(null);

  readonly card = computed<FinesFinderCard>(() => {
    const s = this.settings();
    if (s === undefined) return { kind: 'loading' };
    if (s === null || !s.lookupEnabled) return { kind: 'hidden' };
    const u = this.usage();
    return {
      kind: 'card',
      active: finderActive(s),
      chip: finderChip(s),
      line: finderScheduleLine(s, u),
      fines: u ? { count: u.newFines, label: finesFoundLabel(u.newFines, u.month) } : null,
      lookups: u ? lookupsLabel(u.lookups) : null,
      spend: u ? spendFact(u) : null,
    };
  });

  load(): void {
    this.settingsService
      .get()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (s) => this.settings.set(s), error: () => this.settings.set(null) });
    // Os números são extra: sem eles o cartão segue, só sem a contagem.
    this.lookupService
      .usage()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (u) => this.usage.set(u), error: () => this.usage.set(null) });
  }
}
