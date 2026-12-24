import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { PageCard } from '../../../components/core/page-card/page-card';
import { PersonNamePipe } from '../../../pipes/person-name.pipe';
import type { OdometerView } from '../inspection-view';

/** O "Resumo" da vistoria no visual de hoje: quem, qual carro, o aluguel e o hodômetro. */
@Component({
  selector: 'app-inspection-summary-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageCard, PersonNamePipe, RouterLink],
  host: { class: 'block' },
  template: `
    <app-page-card title="Resumo">
      <dl data-summary class="px-4 sm:px-6 pb-5 sm:pb-6 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-x-6 gap-y-5">
        <div class="min-w-0 flex flex-col gap-0.5">
          <dt class="text-xs uppercase tracking-wide text-fg-subtle">Veículo</dt>
          <dd data-field="vehicle" class="text-sm font-medium text-fg break-words">
            @if (plate(); as p) {
              <span class="font-mono font-semibold tracking-wide">{{ p }}</span>
              @if (vehicle(); as v) {
                · {{ v }}
              }
            } @else {
              {{ vehicle() ?? '—' }}
            }
          </dd>
        </div>

        <div class="min-w-0 flex flex-col gap-0.5">
          <dt class="text-xs uppercase tracking-wide text-fg-subtle">Cor e ano</dt>
          <dd data-field="color-year" class="text-sm font-medium text-fg break-words">{{ colorYear() ?? '—' }}</dd>
        </div>

        <div class="min-w-0 flex flex-col gap-0.5">
          <dt class="text-xs uppercase tracking-wide text-fg-subtle">Motorista</dt>
          <dd data-field="driver" class="text-sm font-medium text-fg break-words">{{ (driverName() | personName) || '—' }}</dd>
        </div>

        <div class="min-w-0 flex flex-col gap-0.5">
          <dt class="text-xs uppercase tracking-wide text-fg-subtle">Contato</dt>
          <dd data-field="phone" class="text-sm font-medium text-fg break-words">{{ phone() ?? '—' }}</dd>
        </div>

        <div class="min-w-0 flex flex-col gap-0.5">
          <dt class="text-xs uppercase tracking-wide text-fg-subtle">ID do aluguel</dt>
          @if (rentalId(); as rental) {
            <dd data-field="rental" class="flex flex-col gap-0.5 min-w-0">
              <span class="font-mono text-sm font-medium text-fg break-all">{{ rental }}</span>
              <a
                data-rental-link
                [routerLink]="['/alugueis', rental]"
                class="-my-3 self-start inline-flex items-center min-h-[44px] text-sm
                       font-semibold text-primary-700 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-400 rounded-lg
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
              >
                Ver aluguel
              </a>
            </dd>
          } @else {
            <dd data-field="rental" class="flex flex-col gap-0.5">
              <span class="text-sm font-medium text-fg">—</span>
              <span class="text-sm text-fg-subtle">Vistoria de frota, sem aluguel.</span>
            </dd>
          }
        </div>

        <div class="min-w-0 flex flex-col gap-0.5">
          <dt class="text-xs uppercase tracking-wide text-fg-subtle">Hodômetro informado</dt>
          @if (odometer(); as odo) {
            <dd data-field="odometer" class="flex flex-col gap-0.5">
              @if (odo.value; as value) {
                <span data-odometer-value class="font-mono text-base font-semibold text-fg">{{ value }}</span>
              } @else {
                <span data-odometer-value class="text-sm font-medium text-fg-subtle">Aguardando o motorista</span>
              }
              @if (odo.hint) {
                <span data-odometer-hint class="text-sm text-fg-subtle leading-snug">{{ odo.hint }}</span>
              }
            </dd>
          }
        </div>
      </dl>
    </app-page-card>
  `,
})
export class InspectionSummaryCard {
  readonly plate = input<string | null>(null);
  readonly vehicle = input<string | null>(null);
  readonly colorYear = input<string | null>(null);
  readonly driverName = input<string | null>(null);
  readonly phone = input<string | null>(null);
  readonly rentalId = input<string | null>(null);
  readonly odometer = input<OdometerView | null>(null);
}
