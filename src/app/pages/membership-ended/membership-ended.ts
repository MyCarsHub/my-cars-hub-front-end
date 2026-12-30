import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';

import { Button } from '../../components/core/button/button';
import { AuthService } from '../../services/auth.service';
import { MembershipEndedService } from '../../services/membership-ended.service';

/** Outside the shell on purpose: with the old token every request of the shell would be refused. */
@Component({
  selector: 'app-membership-ended',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button],
  host: { class: 'block' },
  template: `
    <main class="grid min-h-dvh place-items-center bg-canvas px-4 py-8">
      <section
        class="flex w-full max-w-md flex-col items-center gap-3 rounded-2xl bg-surface px-6 py-12 text-center"
        data-membership-ended
      >
        <h1
          #title
          tabindex="-1"
          class="w-full text-2xl leading-tight tracking-tight text-fg text-balance wrap-anywhere focus:outline-none"
        >
          Você não tem mais acesso a {{ company() }}
        </h1>
        <p class="max-w-xs text-base text-fg-muted text-pretty">{{ hint() }}</p>
        <button appButton full type="button" class="mt-3" data-membership-leave (click)="leave()">
          {{ hasOthers() ? 'Entrar de novo' : 'Sair' }}
        </button>
      </section>
    </main>
  `,
})
export class MembershipEnded {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  /** Read once: signing out clears it while the page is still on screen. */
  private readonly ended = inject(MembershipEndedService).ended();

  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');

  protected readonly company = computed(() => this.ended?.company ?? 'essa empresa');
  protected readonly hasOthers = computed(() => this.ended?.hasOthers ?? false);
  protected readonly hint = computed(() =>
    this.hasOthers()
      ? 'Para abrir as suas outras empresas, entre de novo.'
      : 'Se foi engano, fale com o dono da empresa.',
  );

  constructor() {
    // The screen changed by itself: a screen reader starts at what happened.
    afterNextRender(() => this.title().nativeElement.focus());
  }

  protected leave(): void {
    this.auth.logout();
    void this.router.navigate(['/login'], { replaceUrl: true });
  }
}
