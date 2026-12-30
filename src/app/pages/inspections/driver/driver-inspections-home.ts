import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { PaintedCard, type PaintedTone } from '../../../components/core/painted-card/painted-card';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import {
  VehicleThumb,
  type VehicleThumbSource,
} from '../../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { RENTAL_PHOTO_ANGLES } from '../../../types/rental.types';

/** A way out of the hero: a link (continue, redo) or starting a new inspection of a car. */
export interface HeroAction {
  readonly label: string;
  readonly link?: readonly string[];
  readonly queryParams?: Readonly<Record<string, string>>;
  readonly vehicleId?: string;
}

/** The big block at the top: what the driver has to do about inspections right now. */
export interface DriverInspectionHero {
  /** `primary` = there is something to do; `rose` = refused; `emerald` = waiting; `neutral` = nothing. */
  readonly tone: 'primary' | 'rose' | 'emerald' | 'neutral';
  readonly label: string;
  readonly title: string;
  readonly sub: string;
  readonly actions: readonly HeroAction[];
}

/** One card of "Minhas vistorias". */
export interface DriverInspectionItem {
  readonly id: string;
  readonly plate: string;
  readonly model: string | null;
  readonly statusLabel: string;
  readonly chipClass: string;
  readonly meta: string;
  readonly note: string | null;
  readonly picture: VehicleThumbSource;
  readonly actionLabel: string;
  readonly actionLink: readonly string[];
}

/** The heroes that are a painted card of the app; refused and "nothing to do" have no paint there. */
const PAINTED: Readonly<Partial<Record<DriverInspectionHero['tone'], PaintedTone>>> = {
  primary: 'orange',
  emerald: 'green',
};

/**
 * `/vistorias` for the DRIVER (owner's prototype "Motorista Vistorias"): a hero with the one
 * thing to do now, then "Minhas vistorias" as rows. Presentation only — `InspectionsList`
 * loads the data and decides the hero.
 *
 * States: skeleton, load error with "Tentar novamente", and an empty message (never an empty
 * card). The driver's list has no filters, so "empty with filters" cannot happen here.
 */
@Component({
  selector: 'app-driver-inspections-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    Button,
    DefaultPageLayout,
    Icon,
    ListChevron,
    ListGroup,
    ListRow,
    NgTemplateOutlet,
    PaintedCard,
    RouterLink,
    StatusChip,
    VehicleThumb,
  ],
  templateUrl: './driver-inspections-home.html',
})
export class DriverInspectionsHome {
  readonly state = input.required<'loading' | 'error' | 'ready'>();
  /** A frase do topo: carro por padrao; a lista troca para moto quando as vistorias sao de moto. */
  readonly description = input(
    `Tire as ${RENTAL_PHOTO_ANGLES.length} fotos do carro pelo celular. A locadora confere e aprova.`,
  );
  readonly errorMessage = input<string | null>(null);
  /** `null` while what the hero depends on is still loading. */
  readonly hero = input<DriverInspectionHero | null>(null);
  readonly heroError = input<string | null>(null);
  readonly startError = input<string | null>(null);
  readonly items = input<readonly DriverInspectionItem[]>([]);
  readonly countLabel = input('');
  readonly pageLabel = input<string | null>(null);
  readonly hasPrev = input(false);
  readonly hasNext = input(false);

  readonly retry = output<void>();
  readonly retryHero = output<void>();
  readonly startInspection = output<string>();
  readonly prev = output<void>();
  readonly next = output<void>();

  protected painted(tone: DriverInspectionHero['tone']): PaintedTone | null {
    return PAINTED[tone] ?? null;
  }
}
