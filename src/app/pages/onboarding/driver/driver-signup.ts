import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { LayoutStore } from '../../../components/core/layouts/layout.store';
import { PaintedCard } from '../../../components/core/painted-card/painted-card';
import {
  DRIVER_ONBOARDING_STEPS,
  driverOnboardingStepLabel,
  driverOnboardingStepText,
} from '../../../components/onboarding-path/onboarding-path';
import { CarImage } from '../../../components/vehicles/car-image/car-image';
import { carLook } from '../../../components/vehicles/car-image/car-look';
import { clearServerErrors, parseApiError } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { AuthService } from '../../../services/auth.service';
import { LoggerService } from '../../../services/logger.service';
import { lostAnswer } from '../../../services/lost-answer';
import { OWN_SPACE_LABEL } from '../../../services/own-space';
import type { OwnCar } from '../../../types/own-car.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { formatVehicleLabel } from '../../../utils/display-format';
import { ddmmyyyy } from '../../driver-finance/driver-finance.calc';
import { OwnCarDraft } from '../../driver-owner/car/own-car-draft';
import { OwnCarFields } from '../../driver-owner/car/own-car-fields';
import { CAR_FIELDS, DOCUMENT_FIELDS, IPVA_FIELDS } from '../../driver-owner/car/own-car-form';
import { carLine } from '../../driver-owner/car/own-car.model';
import { OnboardingService } from '../onboarding.service';
import type { DriverOnboardingPayload } from '../onboarding.types';
import { DriverReady } from './driver-ready';
import { StepDriverAccount } from './step-driver-account';

/** The server refused because new driver accounts are not open to this person. */
const CLOSED = 'INDEPENDENT_DRIVER_DISABLED';
const LOST_ACCOUNT =
  'Ficamos sem resposta e não sabemos se a sua conta foi criada. Confira a internet e toque em Continuar: antes de criar, vemos se ela já existe.';

/**
 * Sign-up of the driver with his own car, full screen (drawings `MdoDados`, `MdoCarro`, `MdoPronto`):
 * his data, his car, and ready. "Continuar" creates the account, so from the car on there is no way
 * back, only "Agora não": the car can be registered later in "Meu carro".
 */
@Component({
  selector: 'app-driver-signup',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    Button,
    CarImage,
    DriverReady,
    Icon,
    OwnCarFields,
    PaintedCard,
    StepDriverAccount,
  ],
  providers: [OwnCarDraft],
  templateUrl: './driver-signup.html',
  host: {
    class:
      'fixed inset-0 z-[100] flex flex-col overflow-y-auto bg-canvas text-fg ' + // gate-ok: fe-handmade-overlay it is the whole page over the shell, like today's onboarding, not a dialog
      '[--field-fill:transparent]',
  },
})
export class DriverSignup {
  readonly googleName = input('');
  /** Back to "Dono de locadora ou Motorista", while nothing was created. */
  readonly back = output<void>();
  readonly logout = output<void>();

  private readonly onboarding = inject(OnboardingService);
  private readonly auth = inject(AuthService);
  private readonly layout = inject(LayoutStore);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly logger = inject(LoggerService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly draft = inject(OwnCarDraft);

  private readonly account = viewChild(StepDriverAccount);

  protected readonly phase = signal<'data' | 'car' | 'ready' | 'closed'>('data');
  protected readonly person = signal<DriverOnboardingPayload | null>(null);
  private readonly personValid = signal(false);
  private readonly personFailure = signal<string | null>(null);
  protected readonly car = signal<OwnCar | null>(null);
  protected readonly moreOpen = signal(false);

  protected readonly steps = DRIVER_ONBOARDING_STEPS;
  protected readonly step = computed(() => (this.phase() === 'data' ? 1 : 2));
  protected readonly stepLabel = computed(() => driverOnboardingStepLabel(this.step()));
  protected readonly stepText = computed(() => driverOnboardingStepText(this.step()));
  protected readonly spaceLabel = OWN_SPACE_LABEL;
  protected readonly carFields = CAR_FIELDS;
  protected readonly moreFields = [...DOCUMENT_FIELDS, ...IPVA_FIELDS];

  protected readonly name = computed(
    () => this.person()?.name || this.googleName().trim() || 'Seu nome',
  );
  protected readonly initial = computed(() => this.name().charAt(0).toUpperCase());
  protected readonly category = computed(() => this.person()?.licenseCategory ?? '');
  protected readonly license = computed(() => {
    const person = this.person();
    if (!person) return '';
    const valid = person.licenseExpiry >= todayInBusinessTz();
    return valid
      ? `CNH em dia, categoria ${person.licenseCategory}`
      : `CNH vencida em ${ddmmyyyy(person.licenseExpiry)}`;
  });
  protected readonly licenseValid = computed(() => this.license().startsWith('CNH em dia'));

  /** The answer of the sign-up got lost: the account may exist. */
  private unsure = false;
  private readonly looking = signal(false);
  protected readonly busy = computed(
    () => this.onboarding.loading() || this.looking() || this.draft.saving(),
  );
  protected readonly failure = computed(() =>
    this.phase() === 'data' ? this.personFailure() : this.draft.failure(),
  );

  protected readonly look = computed(
    () => carLook(this.draft.value()) ?? { body: 'hatch' as const, color: 'white' as const },
  );
  protected readonly carTitle = computed(() => {
    const { brand, model, yearModel } = this.draft.value();
    const name = formatVehicleLabel(brand, model);
    return name && yearModel ? `${name}, ${yearModel}` : name || 'O seu carro aparece aqui';
  });
  protected readonly carText = computed(() => {
    const { plate, hodometer } = this.draft.value();
    if (!plate) return '';
    const km = hodometer ? Number(hodometer.replace(/\D/g, '')) : null;
    return carLine({ plate, yearModel: 0, hodometer: km });
  });

  protected setValid(valid: boolean): void {
    this.personValid.set(valid);
  }

  protected next(): void {
    if (this.busy()) return;
    if (this.phase() === 'data') this.createAccount();
    else this.draft.save((car) => this.finish(car));
  }

  protected finish(car: OwnCar | null): void {
    this.car.set(car);
    this.show('ready');
  }

  private createAccount(): void {
    const step = this.account();
    const person = this.person();
    if (!step || !person || !this.personValid()) {
      step?.markAllTouched();
      return;
    }
    clearServerErrors(step.form);
    this.personFailure.set(null);
    if (this.unsure) this.lookForAccount(() => this.sendAccount(person));
    else this.sendAccount(person);
  }

  private sendAccount(person: DriverOnboardingPayload): void {
    this.onboarding
      .finishDriver(person)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          // The kind goes along: it is what gives him his own menu before `/auth/me` answers.
          this.auth.applyFinishResponse(response, 'PERSONAL');
          this.layout.refreshTenants();
          this.hydrate();
          this.show('car');
        },
        error: (err: unknown) => {
          if (parseApiError(err).code === CLOSED) {
            this.apiErrors.claim(err);
            this.show('closed');
            return;
          }
          if (lostAnswer(err)) {
            this.apiErrors.claim(err);
            this.unsure = true;
            this.lookForAccount(() => this.personFailure.set(LOST_ACCOUNT));
            return;
          }
          const form = this.account()?.form;
          const fallback = 'Não foi possível criar sua conta de motorista. Tente novamente.';
          this.personFailure.set(
            form
              ? this.apiErrors.handleForm(err, form, fallback).formMessage
              : this.apiErrors.messageFor(err, fallback),
          );
        },
      });
  }

  /** After a lost answer: created, he goes on to the car. Not known, he stays and nothing is sent. */
  private lookForAccount(missing: () => void): void {
    this.looking.set(true);
    this.auth
      .getMe()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ companies }) => {
          this.looking.set(false);
          if (!companies.some((company) => company.kind === 'PERSONAL')) {
            missing();
            return;
          }
          this.unsure = false;
          this.layout.refreshTenants();
          this.show('car');
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.looking.set(false);
          this.personFailure.set(LOST_ACCOUNT);
        },
      });
  }

  private hydrate(): void {
    this.auth
      .hydrateSession()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.layout.refreshTenants(),
        error: (err: unknown) =>
          this.logger.error('[onboarding] hydrateSession falhou após o cadastro do motorista', err, {
            source: 'onboarding.driverFinish.hydrateSession',
          }),
      });
  }

  /** The step changes under the focus: the new title receives it, and the page starts from the top. */
  private show(phase: 'car' | 'ready' | 'closed'): void {
    this.phase.set(phase);
    afterNextRender(
      () => {
        this.host.scrollTop = 0;
        this.host.querySelector<HTMLElement>('h2[tabindex="-1"]')?.focus();
      },
      { injector: this.injector },
    );
  }
}
