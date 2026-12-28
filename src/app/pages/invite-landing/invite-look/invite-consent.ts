import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

/** The checkbox of the terms, with its own error. Used by every registration behind an invite. */
@Component({
  selector: 'app-invite-consent',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink],
  host: { class: 'iv-accept block', '[class.iv-missing]': 'missing()' },
  template: `
    <label>
      <input
        type="checkbox"
        [formControl]="control()"
        id="onb-terms"
        [attr.aria-invalid]="missing() ? 'true' : null"
        [attr.aria-describedby]="missing() ? 'onb-terms-error' : null"
        (change)="touched.emit()"
      />
      <span>
        Li e aceito os
        <a routerLink="/termos-de-uso" target="_blank" rel="noopener">Termos de uso</a>
        e a
        <a routerLink="/politica-de-privacidade" target="_blank" rel="noopener"
          >Política de privacidade</a
        >.
      </span>
    </label>
    @if (missing()) {
      <p id="onb-terms-error" role="alert">Marque a caixa para aceitar e continuar.</p>
    }
  `,
})
export class InviteConsent {
  readonly control = input.required<FormControl<boolean>>();
  readonly missing = input(false);
  readonly touched = output<void>();
}
