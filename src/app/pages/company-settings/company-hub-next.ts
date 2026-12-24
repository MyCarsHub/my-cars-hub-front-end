import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { ListChevron, ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { PaintedCard, PaintedStats } from '../../components/core/painted-card/painted-card';
import { StatusChip, StatusChipTone } from '../../components/core/status-chip/status-chip';
import { PersonNamePipe } from '../../pipes/person-name.pipe';
import { FineLookupSettingsService } from '../../services/fine-lookup-settings.service';

export interface CompanyHubOwner {
  readonly name: string;
  readonly email: string;
  readonly joinedAt: string;
}

export interface CompanyHubChip {
  readonly label: string;
  readonly tone: StatusChipTone;
  readonly colorClass?: string | null;
}

/** Empresa no visual novo: o cartão da locadora e os atalhos em grupos. Quase só desenha. */
@Component({
  selector: 'app-company-hub-next',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    ListChevron,
    ListGroup,
    ListRow,
    PaintedCard,
    PaintedStats,
    PersonNamePipe,
    RouterLink,
    StatusChip,
  ],
  host: { class: 'flex flex-col gap-stack min-w-0' },
  templateUrl: './company-hub-next.html',
})
export class CompanyHubNext {
  readonly isOwner = input.required<boolean>();
  readonly name = input<string | null>(null);
  readonly document = input('');
  readonly missingDocument = input(false);
  readonly pending = input(false);
  readonly loadError = input<string | null>(null);
  readonly canEdit = input(false);
  readonly chip = input<CompanyHubChip | null>(null);
  readonly owner = input.required<CompanyHubOwner>();
  readonly asaasConnected = input(false);
  readonly documentChange = input<{ from: string; to: string } | null>(null);
  readonly asaasKeyParams = input.required<Record<string, string>>();

  readonly edit = output<void>();
  readonly retry = output<void>();

  /** A mesma condição da vitrine de Integrações: busca desligada ou leitura que falhou, some. */
  protected readonly finesLookup = toSignal(
    inject(FineLookupSettingsService)
      .get()
      .pipe(
        map((settings) => settings.lookupEnabled),
        catchError(() => of(false)),
      ),
    { initialValue: false },
  );

  protected readonly initial = computed(() => this.name()?.trim().charAt(0).toUpperCase() ?? '');
  protected readonly stats = computed(() => {
    const joined = this.owner().joinedAt;
    return joined ? [{ label: 'No MyCarsHub desde', value: joined }] : [];
  });
}
