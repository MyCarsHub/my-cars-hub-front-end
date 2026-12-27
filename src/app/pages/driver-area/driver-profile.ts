import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { ListChevron, ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { LoadFailed } from '../../components/core/load-failed/load-failed';
import { StatusChip, StatusChipTone } from '../../components/core/status-chip/status-chip';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { DRIVER_NAV_ROUTES } from '../../components/sidebar/driver-nav';
import { ThemePicker } from '../../components/theme-picker/theme-picker';
import { PersonNamePipe } from '../../pipes/person-name.pipe';
import { PlatePipe } from '../../pipes/plate.pipe';
import { ApiErrorService } from '../../services/api-error.service';
import { AuthService } from '../../services/auth.service';
import { DriverProfileService } from '../../services/driver-profile.service';
import { NotificationService } from '../../services/notification.service';
import { OWN_SPACE_LABEL, inOwnSpace } from '../../services/own-space';
import { SessionService } from '../../services/session.service';
import { formatDate } from '../../types/dashboard.types';
import { DriverProfileData } from '../../types/driver-ledger.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { formatVehicleLabel } from '../../utils/display-format';
import { formatPhoneDisplay } from '../../utils/phone-mask';
import { companyRoleLabel } from '../../utils/role-labels';
import { daysBetween } from '../driver-finance/driver-finance.calc';
import { ProfileExit, ProfileHero } from '../profile/profile-parts';
import { DriverContactSheet } from './driver-contact-sheet';
import { DriverOwnRows } from './driver-own-rows';

/**
 * `/perfil` for a DRIVER (approved drawing `MotPerfilTela`), in the family of the rental company's
 * profile: the orange card of the person and groups of rows. What he may edit, phone and address,
 * opens in a sheet; the rest of the record is read-only.
 *
 * Two readers: who was invited by a rental company sees his active rental, and nothing about plans
 * or charges; who drives his own car sees the car and the plan, and no word about a rental company.
 *
 * Not here, on purpose: "Rever o tour" (`TOUR_STEPS` is the FLEET tour, none of its anchors is on
 * the driver's menu) and, from the drawing, the photo and "Avisar" (the server has neither). The
 * CPF arrives masked and is rendered as received.
 */
@Component({
  selector: 'app-driver-profile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DefaultPageLayout,
    DriverContactSheet,
    DriverOwnRows,
    ListChevron,
    ListGroup,
    ListRow,
    LoadFailed,
    PersonNamePipe,
    PlatePipe,
    ProfileExit,
    ProfileHero,
    RouterLink,
    StatusChip,
    ThemePicker,
  ],
  templateUrl: './driver-profile.html',
})
export class DriverProfile implements OnInit {
  private readonly profiles = inject(DriverProfileService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly auth = inject(AuthService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly navRoutes = inject(DRIVER_NAV_ROUTES);

  /** Where the rental and the support go — the menu's own map, so the demo follows. */
  protected readonly rentalBase = this.navRoutes.aluguel ?? '/alugueis';
  protected readonly supportRoute = this.navRoutes.suporte ?? '/suporte';
  /** His own space: nobody registered him, so nothing here speaks of a rental company. */
  protected readonly ownSpace = inOwnSpace(this.session);

  protected readonly profile = signal<DriverProfileData | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly editing = signal(false);

  protected readonly name = computed(
    () => this.profile()?.name || this.session.getItem('name') || '—',
  );
  protected readonly email = computed(
    () => this.profile()?.email || this.session.getItem('email') || '—',
  );
  protected readonly initials = computed(() => {
    const value = this.name();
    if (value === '—') return '?';
    return value
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
  });
  /** Under the name: what he is, and for whom. */
  protected readonly line = computed(() =>
    this.ownSpace
      ? OWN_SPACE_LABEL
      : [companyRoleLabel('DRIVER'), this.profile()?.companyName].filter(Boolean).join(' · '),
  );

  protected readonly phone = computed(() => formatPhoneDisplay(this.profile()?.phone ?? ''));
  protected readonly address = computed(() => {
    const a = this.profile()?.address;
    return a ? [a.street, a.number, a.complement, a.district, a.city, a.uf].filter(Boolean).join(', ') : '';
  });
  protected readonly license = computed(() => {
    const p = this.profile();
    if (!p?.licenseCategory) return null;
    const until = p.licenseExpiry;
    const chip: { label: string; tone: StatusChipTone } | null = !until
      ? null
      : until < todayInBusinessTz()
        ? { label: 'Vencida', tone: 'red' }
        : { label: 'Em dia', tone: 'green' };
    return {
      text: `Categoria ${p.licenseCategory}${until ? ` · válida até ${formatDate(until)}` : ''}`,
      chip,
    };
  });

  protected readonly rentalLine = computed(() => {
    const r = this.profile()?.activeRental;
    if (!r) return '';
    const since = r.startDate ? `desde ${formatDate(r.startDate)}` : '';
    return [formatVehicleLabel(r.brand, r.model), since].filter(Boolean).join(', ');
  });
  /** The number of the card, from the first day of the rental. A rental yet to start has none. */
  protected readonly daysWithCar = computed(() => {
    const start = this.profile()?.activeRental?.startDate;
    const days = start ? daysBetween(start, todayInBusinessTz()) : 0;
    return days > 0 ? days : null;
  });

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loadError.set(null);
    this.profiles.get().subscribe({
      next: (profile) => this.profile.set(profile),
      error: (err: unknown) =>
        this.loadError.set(
          this.apiErrors.messageFor(err, 'Não foi possível carregar o seu perfil. Tente novamente.'),
        ),
    });
  }

  protected contactSaved(profile: DriverProfileData): void {
    this.profile.set(profile);
    this.loadError.set(null);
    this.editing.set(false);
    this.notifications.success('Seus dados foram atualizados.');
  }

  protected logout(): void {
    this.auth.logout();
    void this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}
