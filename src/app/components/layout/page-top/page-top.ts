import { Location, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { Router } from '@angular/router';

import { SessionService } from '../../../services/session.service';
import { DockStore } from '../../core/dock/dock.store';
import { Icon } from '../../core/icon/icon';
import { LayoutStore } from '../../core/layouts/layout.store';
import { NotificationBell } from '../../notification-bell/notification-bell';

/**
 * A primeira linha de TODA página no celular, no visual novo: o título grande e, à direita, o sino e
 * a inicial da conta, que abre o menu (trocar de empresa, perfil, sair). Na tela inicial, a inicial
 * vem à esquerda de "Olá," e o nome. No detalhe fica só o título: voltar, agir e os 3 pontos moram
 * na barra de baixo. Nas telas sem a barra (criar, editar, contratos, preço das multas), o voltar vem
 * antes do título.
 *
 * Quem decide o que aparece é o `DockStore.head`; com `null` a página desenha o cabeçalho de hoje e
 * não monta este componente (ver `default-page-layout`). A etiqueta de situação entra por projeção.
 */
@Component({
  selector: 'app-page-top',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, NgTemplateOutlet, NotificationBell],
  // 8px até os botões, o mesmo que há entre eles: é o que deixa "Notas do aluguel" numa linha.
  host: { class: 'flex items-start justify-between gap-2' },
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
        (click)="openAccount()"
        data-page-account
      >
        {{ initial() }}
      </button>
    </ng-template>

    @if (greeting(); as name) {
      <div class="flex min-w-0 items-center gap-3">
        <ng-container [ngTemplateOutlet]="account" />
        <h1 [id]="titleId()" class="m-0 min-w-0 font-bold tracking-tight text-fg">
          <span class="block text-base font-normal leading-5 tracking-normal text-fg-body"
            >Olá,</span
          >
          <span class="block truncate text-head-name">{{ name }}</span>
        </h1>
      </div>
    } @else {
      @if (store.head() === 'form' && store.up() && !store.footerBack()) {
        <button
          type="button"
          class="press -mr-1 grid size-12 flex-none place-items-center rounded-full bg-surface text-fg
                 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-400"
          aria-label="Voltar"
          (click)="goBack()"
          data-page-back
        >
          <app-icon name="chevron-left" [size]="24" />
        </button>
      }
      <div class="flex min-w-0 grow flex-wrap items-center gap-x-3 gap-y-2">
        @if (title()) {
          <h1
            [id]="titleId()"
            class="m-0 min-w-0 text-head font-bold tracking-tight text-fg break-words
                   max-[389px]:text-3xl max-[374px]:tracking-tighter"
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
  private readonly location = inject(Location);
  private readonly router = inject(Router);

  /** A letra da empresa; a da pessoa, para o motorista e onde não há empresa. */
  protected readonly initial = computed(() => {
    const company = this.layout.selectedTenant();
    if (company.id && this.session.getCompanyRoleFromToken() !== 'DRIVER') return company.initial;
    return (this.session.getItem('name')?.trim().charAt(0) || 'C').toUpperCase();
  });

  /** O mesmo Menu da barra, já aberto em quem está usando: trocar de empresa, ou a conta. */
  protected openAccount(): void {
    this.layout.openMobile();
    if (!this.layout.isTenantOpen()) this.layout.toggleTenant();
  }

  /** O voltar da própria página, a tela de onde a pessoa veio ou, num link direto, a página acima. */
  protected goBack(): void {
    const own = this.store.back();
    const from = this.location.getState() as { navigationId?: number } | null;
    if (own) own.run();
    else if ((from?.navigationId ?? 0) > 1) this.location.back();
    else void this.router.navigateByUrl(this.store.up() ?? '/');
  }
}
