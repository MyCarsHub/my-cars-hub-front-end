import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { FormBoard } from '../../../components/core/form-board/form-board';
import { LoadFailed } from '../../../components/core/load-failed/load-failed';
import { PageCard } from '../../../components/core/page-card/page-card';
import { BackLink } from '../../../components/core/back-link/back-link';
import { FormLoading } from '../../../components/core/form-board/form-loading';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { CarImage } from '../../../components/vehicles/car-image/car-image';
import { carLook } from '../../../components/vehicles/car-image/car-look';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import { OwnCarService } from '../../../services/own-car.service';
import { formatVehicleLabel } from '../../../utils/display-format';
import { OwnCarDraft } from './own-car-draft';
import { OwnCarFields } from './own-car-fields';
import {
  CAR_FIELDS,
  DETAIL_FIELDS,
  DOCUMENT_FIELDS,
  IPVA_FIELDS,
  PAPER_FIELDS,
  PURCHASE_FIELDS,
} from './own-car-form';
import { carLine } from './own-car.model';

const HOME = '/meu-carro';

/**
 * Registers the own car or edits it: the server says which, because there is at most one. That is
 * also why `/meu-carro/novo` with a car already registered opens the edit instead of a second car.
 */
@Component({
  selector: 'app-own-car-form-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    BackLink,
    CarImage,
    DefaultPageLayout,
    FormBoard,
    FormLoading,
    LoadFailed,
    OwnCarFields,
    PageCard,
  ],
  providers: [OwnCarDraft],
  template: `
    <app-default-page-layout [title]="editing() ? 'Editar carro' : 'Cadastrar carro'">
      <app-back-link pageBack placement="top" link="/meu-carro" label="Meu carro" />
      @if (state() === 'loading') {
        <app-form-loading label="Abrindo os dados do carro." />
      } @else if (state() === 'error') {
        <app-load-failed [message]="unread()" (retry)="load()" (back)="leave()" />
      } @else {
        <form novalidate (submit)="$event.preventDefault(); save()">
          <app-form-board
            [missing]="draft.missing()"
            saveLabel="Salvar carro"
            [ready]="{ label: 'Tudo certo', text: name() }"
            [saving]="draft.saving()"
            (save)="save()"
            (cancelled)="leave()"
          >
            @if (draft.failure(); as message) {
              <app-alert-banner variant="error" [message]="message" />
            }
            @for (card of cards; track card.title) {
              <app-page-card [title]="card.title">
                <app-own-car-fields class="px-card pb-card sm:px-6 sm:pb-6" [form]="draft.form()" [fields]="card.fields" />
              </app-page-card>
            }
            <div summary class="space-y-3">
              @if (look(); as art) {
                <app-car-image [body]="art.body" [color]="art.color" sizes="320px" />
              }
              <p class="m-0 text-lg/6 text-fg">{{ name() }}</p>
              <p class="m-0 text-base text-fg-muted tabular-nums">{{ line() }}</p>
            </div>
          </app-form-board>
        </form>
      }
    </app-default-page-layout>
  `,
})
export class OwnCarFormPage {
  private readonly cars = inject(OwnCarService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly draft = inject(OwnCarDraft);

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly unread = signal('');
  protected readonly editing = computed(() => this.draft.car() !== null);

  protected readonly cards = [
    { title: 'O carro', fields: [...CAR_FIELDS, ...DETAIL_FIELDS] },
    { title: 'Documentos', fields: [...DOCUMENT_FIELDS, ...PAPER_FIELDS] },
    { title: 'IPVA', fields: IPVA_FIELDS },
    { title: 'Compra', fields: PURCHASE_FIELDS },
  ] as const;

  protected readonly look = computed(() => carLook(this.draft.value()));
  protected readonly name = computed(() => {
    const { brand, model } = this.draft.value();
    return formatVehicleLabel(brand, model) || 'Seu carro';
  });
  protected readonly line = computed(() => {
    const { plate, yearModel, hodometer } = this.draft.value();
    if (!plate) return '';
    const km = hodometer ? Number(hodometer.replace(/\D/g, '')) : null;
    return carLine({ plate, yearModel: Number(yearModel), hodometer: km });
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.state.set('loading');
    this.cars
      .get()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (car) => {
          if (car) this.draft.edit(car);
          this.state.set('ready');
        },
        error: (err: unknown) => {
          this.unread.set(this.apiErrors.messageFor(err, 'Não foi possível abrir o seu carro.'));
          this.state.set('error');
        },
      });
  }

  protected save(): void {
    const editing = this.editing();
    this.draft.save(() => {
      this.notifications.success(editing ? 'Carro atualizado.' : 'Carro cadastrado.');
      this.leave();
    });
  }

  protected leave(): void {
    void this.router.navigateByUrl(HOME);
  }
}
