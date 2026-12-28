import { NgOptimizedImage } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../../components/core/icon/icon';
import { initialOf } from '../invite-landing/invite-look/initial-of';
import { InviteSteps } from '../invite-landing/invite-look/invite-steps';

/**
 * The page of a registration behind an invite: header with the company, the step's title, the
 * progress, the white card of the person, and what the step asks (projected). `[person]` goes inside
 * the white card, `[fields]` right under it, and `[foot]` holds the buttons: stuck to the bottom of
 * a phone, in the column of a computer.
 */
@Component({
  selector: 'app-invite-registration',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [NgOptimizedImage, RouterLink, Icon, InviteSteps],
  styleUrl: './invite-registration.css',
  host: { class: 'iv-reg' },
  template: `
    <header class="iv-reg-top">
      <a
        routerLink="/"
        class="press inline-flex min-h-11 items-center"
        aria-label="MyCarsHub, início"
      >
        <img
          ngSrc="svg/logo-my-cars-hub-complete-dark.svg"
          width="173"
          height="23"
          priority
          alt=""
        />
      </a>
      <span class="iv-chip" data-testid="company-chip">
        <span class="iv-mark" aria-hidden="true">{{ companyInitial() }}</span>
        <span class="iv-chip-text">
          <span class="iv-chip-name">{{ companyName() }}</span>
          <span class="iv-chip-sep">{{ ' · ' }}</span>
          <span class="iv-chip-role">{{ roleLabel() }}</span>
        </span>
      </span>
    </header>
    <main>
      <div>
        <h1 class="iv-title">{{ title() }}</h1>
        <p class="iv-lead">{{ lead() }}</p>
      </div>
      @if (total() > 0) {
        <app-invite-steps [current]="current()" [total]="total()" />
      } @else {
        <div class="h-6"></div>
      }
      <div class="iv-cols">
        <div class="iv-side" [class.max-lg:hidden]="hideCardOnPhone()">
          <section class="iv-id iv-white" aria-label="Seu cadastro">
            <div class="iv-id-head">
              <span class="iv-mark iv-round" aria-hidden="true">{{ personInitial() }}</span>
              <div class="min-w-0">
                <h2>{{ personName() || 'Você' }}</h2>
                <p>{{ roleLabel() }} na {{ companyName() }}</p>
              </div>
            </div>
            <dl>
              @if (phone()) {
                <div>
                  <dt>Telefone</dt>
                  <dd>{{ phone() }}</dd>
                </div>
              }
              <div>
                <dt>CPF</dt>
                <dd class="iv-yes"><app-icon name="check" />Confirmado</dd>
              </div>
            </dl>
            <ng-content select="[person]" />
          </section>
          <ng-content select="[fields]" />
        </div>
        <div class="iv-main">
          <ng-content />
          <footer class="iv-foot"><ng-content select="[foot]" /></footer>
        </div>
      </div>
    </main>
  `,
})
export class InviteRegistration {
  readonly companyName = input.required<string>();
  readonly roleLabel = input.required<string>();
  readonly title = input.required<string>();
  readonly lead = input.required<string>();
  readonly personName = input('');
  readonly phone = input('');
  readonly current = input(1);
  /** A step that only asks something new does not repeat the person on a phone. */
  readonly hideCardOnPhone = input(false);
  /** `0` = no progress to show (the vehicle owner corrects one thing and goes on). */
  readonly total = input(0);

  protected readonly companyInitial = computed(() => initialOf(this.companyName()));
  protected readonly personInitial = computed(() => initialOf(this.personName()) || 'V');
}
