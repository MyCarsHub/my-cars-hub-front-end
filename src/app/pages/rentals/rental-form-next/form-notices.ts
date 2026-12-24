import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import type { RentalPreflightItem } from '../../../types/rental.types';
import type { PreflightSummaryItem } from '../rental-preflight';
import type { CompleteLink, MissingSentence } from '../rental-readiness';

export interface MissingLine {
  readonly key: string;
  readonly sentence: MissingSentence;
  readonly link: CompleteLink | null;
}

/**
 * O que a conferência do servidor respondeu e não cabe num campo: o que impede, com o atalho para
 * resolver, a conferência que falhou e os avisos que não impedem.
 */
@Component({
  selector: 'app-rf-notices',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, RouterLink],
  host: { class: 'block space-y-3 empty:hidden' },
  template: `
    @if (missing().length || refused().length) {
      <!-- tabindex=-1: recebe o foco depois de uma recusa do salvar. -->
      <app-alert-banner
        variant="error"
        data-preflight-summary
        data-testid="preflight-summary"
        tabindex="-1"
        class="scroll-mt-24 rounded-inner focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-400"
      >
        <p class="text-base">Ajuste antes de salvar</p>
        <ul class="mt-1 space-y-1 text-base font-normal">
          @for (line of missing(); track line.key) {
            <li class="flex flex-wrap items-center justify-between gap-x-4" data-testid="preflight-missing">
              <span class="min-w-0"
                >@if (line.sentence.bold) {<b class="font-medium">{{ line.sentence.bold }}</b>}{{ line.sentence.text }}</span
              >
              @if (line.link; as link) {
                <a
                  [routerLink]="link.commands"
                  [queryParams]="link.queryParams"
                  [attr.aria-label]="line.sentence.ariaLabel || null"
                  [class]="action"
                  >Completar</a
                >
              }
            </li>
          }
          @for (entry of refused(); track entry.item.code + entry.item.field) {
            <li class="flex flex-wrap items-center justify-between gap-x-4">
              <span class="min-w-0">{{ entry.text }}</span>
              @if (entry.link; as link) {
                <a [routerLink]="link.commands" [queryParams]="link.queryParams" [class]="action">{{ link.label }}</a>
              }
            </li>
          }
        </ul>
      </app-alert-banner>
    }
    @if (unavailable()) {
      <app-alert-banner
        variant="info"
        data-testid="preflight-unavailable"
        message="Não foi possível conferir agora; o sistema confere de novo ao salvar."
      />
    }
    @if (warnings().length) {
      <app-alert-banner variant="warning" data-testid="preflight-warnings">
        <p class="text-base">Atenção (não impede salvar)</p>
        <ul class="mt-1 space-y-1 text-base font-normal">
          @for (warning of warnings(); track warning.code + warning.message) {
            <li>{{ warning.message }}</li>
          }
        </ul>
      </app-alert-banner>
    }
  `,
})
export class FormNotices {
  readonly missing = input<readonly MissingLine[]>([]);
  readonly refused = input<readonly PreflightSummaryItem[]>([]);
  readonly unavailable = input(false);
  readonly warnings = input<readonly RentalPreflightItem[]>([]);

  protected readonly action =
    'inline-flex min-h-11 items-center rounded-field underline underline-offset-4 ' +
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';
}
