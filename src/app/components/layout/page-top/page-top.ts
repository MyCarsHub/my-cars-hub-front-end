import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { SessionService } from '../../../services/session.service';
import { DockStore } from '../../core/dock/dock.store';
import { LayoutStore } from '../../core/layouts/layout.store';
import { NotificationBell } from '../../notification-bell/notification-bell';

/**
 * A primeira linha de TODA página no celular, no visual novo: o título grande e, à direita, o sino e
 * a inicial da conta, que abre o menu (trocar de empresa, perfil, sair). Na tela inicial, a inicial
 * vem à esquerda de "Olá," e o nome. No detalhe fica só o título: voltar, agir e os 3 pontos moram
 * na barra de baixo.
 *
 * Quem decide o que aparece é o `DockStore.head`; com `null` a página desenha o cabeçalho de hoje e
 * não monta este componente (ver `default-page-layout`). A etiqueta de situação entra por projeção.
 */
@Component({
  selector: 'app-page-top',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, NotificationBell],
  host: { class: 'flex items-start justify-between gap-3' },
  template: `
    <ng-template #account>
      <button
        type="button"
        class="press grid size-12 flex-none place-items-center rounded-full bg-surface-strong text-bar
               font-semibold text-fg focus-visible:outline-2 focus-visible:outline-offset-2
               focus-visible:outline-primary-400"
        aria-haspopup="dialog"
        aria-label="Sua conta"
        [attr.aria-expanded]="layout.isMobileOpen()"
        (click)="layout.openMobile()"
        data-page-account
      >
        {{ initial() }}
      </button>
    </ng-template>

    @if (greeting(); as name) {
      <div class="flex min-w-0 items-center gap-3">
        <ng-container [ngTemplateOutlet]="account" />
        <h1 [id]="titleId()" class="m-0 min-w-0 font-bold tracking-tight text-fg">
          <span class="block text-base font-normal leading-5 tracking-normal text-fg-body">Olá,</span>
          <span class="block truncate text-head-name">{{ name }}</span>
        </h1>
      </div>
    } @else {
      <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        @if (title()) {
          <h1
            [id]="titleId()"
            class="m-0 min-w-0 text-head font-bold tracking-tight text-fg break-words max-[374px]:text-3xl"
          >
            {{ title() }}
          </h1>
        }
        <ng-content />
      </div>
    }
    @if (store.head() !== 'detail') {
      <div class="flex flex-none gap-2" data-page-corner>
        @if (store.head() === 'place') {
          <app-notification-bell variant="round" />
        }
        @if (!greeting()) {
          <ng-container [ngTemplateOutlet]="account" />
        }
      </div>
    }
  `,
})
export class PageTop {
  readonly title = input('');
  /** O primeiro nome: troca o título por "Olá," e o nome (a tela inicial). */
  readonly greeting = input<string | null>(null);
  readonly titleId = input<string | null>(null);

  protected readonly store = inject(DockStore);
  protected readonly layout = inject(LayoutStore);
  private readonly session = inject(SessionService);

  /** A letra da empresa; a da pessoa, para o motorista e onde não há empresa. */
  protected readonly initial = computed(() => {
    const company = this.layout.selectedTenant();
    if (company.id && this.session.getCompanyRoleFromToken() !== 'DRIVER') return company.initial;
    return (this.session.getItem('name')?.trim().charAt(0) || 'C').toUpperCase();
  });
}
