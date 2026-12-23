import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';

import { SegmentedTabs } from '../../../components/core/segmented-tabs/segmented-tabs';

export type MoneyScreen = 'ganhos' | 'custos' | 'metas';

/** Ganhos, Custos and Metas side by side on the phone, where the side menu is not on screen. */
@Component({
  selector: 'app-money-nav',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SegmentedTabs],
  host: { class: 'block lg:hidden' },
  template: `<app-segmented-tabs
    ariaLabel="Financeiro"
    [options]="screens"
    [value]="current()"
    (selected)="open($event)"
  />`,
})
export class MoneyNav {
  readonly current = input.required<MoneyScreen>();

  private readonly router = inject(Router);

  protected readonly screens: readonly { value: MoneyScreen; label: string }[] = [
    { value: 'ganhos', label: 'Ganhos' },
    { value: 'custos', label: 'Custos' },
    { value: 'metas', label: 'Metas' },
  ];

  protected open(screen: MoneyScreen): void {
    if (screen !== this.current()) void this.router.navigate(['/meu-painel', screen]);
  }
}
