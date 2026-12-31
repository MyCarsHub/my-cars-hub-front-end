import { ChangeDetectionStrategy, Component, OnInit, computed, input, model, output, signal, viewChild } from '@angular/core';

import { ListChevron, ListRow } from '../../../../components/core/list-group/list-group';
import type {
  ChargeResolutionOnClose,
  ChargeResolutionRequest,
} from '../../../../types/charge-resolution.types';
import type { RentalChargeDto, RentalResponseDto } from '../../../../types/rental.types';
import { plannedLine } from '../../charge-resolution/charge-resolution';
import { ResolveChargeSheet } from '../../charge-resolution/resolve-charge-sheet';
import { brl } from '../../charges-flex/charges-flex';
import { chargeRow } from '../rental-charges-card/rental-charge-rows';

/** What the finishing dialog gives to the block the page draws inside it. */
export interface EndRentalSlot {
  /** The day the rental ends, as chosen in the dialog. */
  readonly $implicit: string;
  readonly busy: boolean;
}

interface Line {
  readonly charge: RentalChargeDto;
  readonly name: string;
  readonly detail: string;
  readonly answered: boolean;
}

/**
 * The overdue charges of the rental being finished or canceled that never went to Asaas, one line
 * each, with the same question of "Resolver parcela". The answers leave with the body of the ending;
 * what is not answered stays overdue. Without such a charge (or on an older server) nothing shows.
 */
@Component({
  selector: 'app-end-rental-late-charges',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ListChevron, ListRow, ResolveChargeSheet],
  host: { class: 'block empty:hidden' },
  template: `
    @if (lines().length > 0) {
      <section aria-labelledby="end-late-charges" data-testid="end-late-charges">
        <h3 id="end-late-charges" class="text-sm font-medium text-fg-soft">
          {{ lines().length === 1 ? 'Parcela atrasada' : lines().length + ' parcelas atrasadas' }}
        </h3>
        <p class="mt-0.5 text-sm text-pretty text-fg-muted">
          {{ lines().length === 1 ? 'Se não resolver agora, ela continua em atraso.' : 'O que não resolver agora continua em atraso.' }}
        </p>
        <div class="-mx-card mt-1">
          @for (line of lines(); track line.charge.id) {
            <button type="button" appListRow [disabled]="busy()" data-testid="end-late-charge" (click)="openId.set(line.charge.id)">
              <span class="t"><b>{{ line.name }}</b><small class="tabular-nums">{{ line.detail }}</small></span>
              <span class="v" [class.add]="!line.answered">{{ line.answered ? 'Mudar' : 'Resolver' }}</span>
              <app-list-chevron />
            </button>
          }
        </div>
      </section>
    }
    @defer (when open()) {
      @if (open(); as charge) {
        <app-resolve-charge-sheet
          [charge]="charge" [rental]="rental()" [name]="nameOf()(charge)" [driverName]="driverName()"
          [today]="today()" [returnedDay]="closedOn()" [closing]="when()" [initial]="answerOf(charge.id)"
          [canAgree]="canAgree()(charge)" (answered)="answer(charge.id, $event)" (cleared)="drop(charge.id)"
          (agreement)="agreement.emit(charge)" (closed)="openId.set(null)"
        />
      }
    }
  `,
})
export class EndRentalLateCharges implements OnInit {
  /** The charges of the page, in its order. */
  readonly charges = input.required<readonly RentalChargeDto[]>();
  readonly rental = input.required<RentalResponseDto>();
  readonly closedOn = input.required<string>();
  readonly today = input.required<string>();
  readonly intent = input<'complete' | 'cancel'>('complete');
  readonly busy = input(false);
  readonly driverName = input<string | null>(null);
  readonly nameOf = input.required<(charge: RentalChargeDto) => string>();
  readonly canAgree = input.required<(charge: RentalChargeDto) => boolean>();
  readonly answers = model.required<readonly ChargeResolutionOnClose[]>();
  readonly agreement = output<RentalChargeDto>();

  private readonly sheet = viewChild(ResolveChargeSheet);
  protected readonly openId = signal<string | null>(null);
  private readonly late = computed(() => this.charges().filter((c) => c.canResolveOnClose));
  protected readonly open = computed(() => this.late().find((c) => c.id === this.openId()) ?? null);
  protected readonly when = computed(
    () => `Vale quando você ${this.intent() === 'cancel' ? 'cancelar' : 'concluir'} o aluguel.`,
  );

  protected readonly lines = computed<readonly Line[]>(() =>
    this.late().map((charge) => {
      const answer = this.answerOf(charge.id);
      const late = chargeRow(charge, this.today()).late?.toLowerCase();
      return {
        charge,
        name: this.nameOf()(charge),
        detail: answer ? plannedLine(answer, charge.amount) : [brl(charge.amount), late].filter(Boolean).join(', '),
        answered: !!answer,
      };
    }),
  );

  /** Each opening of the dialog starts with nothing answered. */
  ngOnInit(): void {
    this.answers.set([]);
  }

  protected answerOf(chargeId: string): ChargeResolutionOnClose | null {
    return this.answers().find((a) => a.chargeId === chargeId) ?? null;
  }

  protected answer(chargeId: string, answer: ChargeResolutionRequest): void {
    this.answers.update((all) => [
      ...all.filter((a) => a.chargeId !== chargeId),
      { chargeId, ...answer },
    ]);
    this.sheet()?.close();
  }

  protected drop(chargeId: string): void {
    this.answers.update((all) => all.filter((a) => a.chargeId !== chargeId));
  }
}
