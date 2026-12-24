import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ListChevron, ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { PaintedCard } from '../../components/core/painted-card/painted-card';
import { ThemePicker } from '../../components/theme-picker/theme-picker';
import { PersonNamePipe } from '../../pipes/person-name.pipe';

export interface ProfilePlan {
  readonly eyebrow: string;
  readonly title: string;
  readonly detail: string;
  readonly status: string;
  readonly pending: boolean;
  readonly cta: string;
}

export interface ProfileCompany {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly active: boolean;
}

/** Perfil no visual novo: o cartão da pessoa e os grupos. Só desenha. */
@Component({
  selector: 'app-profile-next',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ListChevron,
    ListGroup,
    ListRow,
    PaintedCard,
    PersonNamePipe,
    RouterLink,
    ThemePicker,
  ],
  host: { class: 'flex flex-col gap-stack min-w-0' },
  templateUrl: './profile-next.html',
})
export class ProfileNext {
  readonly name = input.required<string>();
  readonly initials = input.required<string>();
  readonly email = input.required<string>();
  readonly role = input.required<string>();
  readonly documentType = input.required<string>();
  readonly document = input.required<string>();
  readonly companyName = input.required<string>();
  readonly companies = input.required<readonly ProfileCompany[]>();
  /** `null` para quem não abre `/billing`. */
  readonly plan = input.required<ProfilePlan | null>();

  readonly billing = output<void>();
  readonly tour = output<void>();
  readonly logout = output<void>();
}
