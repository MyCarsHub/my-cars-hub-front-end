import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ChecklistReminderView } from './checklist-view';

/**
 * As linhas do "Quando puder" (Asaas, dados da empresa): uma por lembrete pendente, a linha de
 * atalho igual à de Integrações nas Configurações. Mora sempre dentro de uma superfície (a
 * folha dos passos ou o cartão do nível), por isso o fundo é o da página: dois tons só.
 */
@Component({
  selector: 'app-checklist-reminders',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  styleUrl: './achievements.css',
  host: { class: 'block' },
  template: `
    <div class="ck-rl">
      @for (r of reminders(); track r.code) {
        <a class="ck-lr" [routerLink]="r.link" [attr.data-reminder]="r.code">
          <span class="w-11 h-11 rounded-xl bg-primary-500/10 flex items-center justify-center shrink-0">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"
              fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
              stroke-linejoin="round" class="text-primary-600 dark:text-primary-400" aria-hidden="true">
              @if (r.icon === 'wallet') {
                <path d="M3 7a2 2 0 0 1 2-2h13v4" />
                <path d="M3 7v10a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2z" />
                <path d="M16.5 14h.01" />
              } @else {
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
              }
            </svg>
          </span>
          <span class="ck-lt">
            <b>{{ r.title }}</b>
            <span>{{ r.text }}</span>
          </span>
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
            stroke-linejoin="round" class="text-fg-faint shrink-0" aria-hidden="true">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </a>
      }
    </div>
  `,
})
export class ChecklistReminders {
  readonly reminders = input.required<readonly ChecklistReminderView[]>();
}
