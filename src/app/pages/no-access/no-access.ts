import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { Button } from '../../components/core/button/button';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { AccessSyncService } from '../../services/access-sync.service';
import { AccessService } from '../../services/access.service';
import { TEAM_HOME } from '../../utils/home-route';

/**
 * The safe page of `/inicio`: the person is in the company and no area was given to them, or the
 * access could not be read. As soon as there is an area to show, it leaves by itself.
 */
@Component({
  selector: 'app-no-access',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, DefaultPageLayout, RouterLink],
  host: { class: 'block' },
  template: `
    <app-default-page-layout title="Início">
      <section
        class="bg-surface rounded-2xl px-6 py-12 text-center flex flex-col items-center gap-3"
        data-no-access
      >
        <h2 class="text-lg font-semibold text-fg">{{ copy().title }}</h2>
        <p class="text-sm text-fg-muted max-w-xs text-pretty">{{ copy().hint }}</p>
        <div class="mt-3 flex w-full max-w-xs flex-col gap-2">
          <button appButton type="button" full [phase]="busy() ? 'busy' : 'idle'" (click)="retry()">
            {{ copy().action }}
          </button>
          <a appButton="neutral" full routerLink="/suporte">Falar com o suporte</a>
        </div>
      </section>
    </app-default-page-layout>
  `,
})
export class NoAccess {
  private readonly access = inject(AccessService);
  private readonly sync = inject(AccessSyncService);
  private readonly router = inject(Router);

  protected readonly busy = signal(false);

  protected readonly copy = computed(() =>
    this.access.isUnread()
      ? {
          title: 'Não conseguimos ler o seu acesso',
          hint: 'Confira a internet e tente de novo.',
          action: 'Tentar de novo',
        }
      : {
          title: 'Nenhuma área liberada para você',
          hint: 'Fale com o dono da empresa para ele liberar o que você precisa ver.',
          action: 'Verificar de novo',
        },
  );

  constructor() {
    effect(() => {
      const home = this.access.home();
      if (home !== TEAM_HOME) void this.router.navigateByUrl(home, { replaceUrl: true });
    });
  }

  protected retry(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.sync.refresh().subscribe(() => this.busy.set(false));
  }
}
