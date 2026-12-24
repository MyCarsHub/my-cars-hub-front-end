import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { ListGroup } from '../../../components/core/list-group/list-group';
import { PageCard } from '../../../components/core/page-card/page-card';
import { StickyActionBar } from '../../../components/core/sticky-action-bar/sticky-action-bar';
import { UnitBlocks } from '../../../components/core/unit-blocks/unit-blocks';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { PersonNamePipe } from '../../../pipes/person-name.pipe';
import type { Inspection, InspectionStatus } from '../../../types/inspection.types';
import type { AngleSlot } from '../capture-slots';
import { carName, kindLabel } from '../inspection-view';
import { InspectionRejectedCard } from './inspection-rejected-card';

/** Os ângulos de fora do carro; o resto (pneus, motor, interior, peças da moto) é o segundo grupo. */
const OUTSIDE = new Set([
  'FRONT', 'BACK', 'LEFT', 'RIGHT', 'FRONT_LEFT_CORNER', 'FRONT_RIGHT_CORNER', 'REAR_LEFT_CORNER', 'REAR_RIGHT_CORNER',
]);

/**
 * Fazer a vistoria no visual novo (dono e gerente): o andamento, os quadros em dois grupos, o
 * hodômetro e a ficha. Só desenha; câmera, envio e finalização continuam na página.
 */
@Component({
  selector: 'app-inspection-capture-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner, Button, FieldControl, FormField, Icon, InspectionRejectedCard, KvList, ListGroup, PageCard,
    PersonNamePipe, ReactiveFormsModule, StickyActionBar, UnitBlocks,
  ],
  host: { class: 'block' },
  template: `
    <div class="grid items-start gap-stack lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_23.75rem]">
      <div class="min-w-0 space-y-stack">
        @if (status() === 'REJECTED') {
          <app-inspection-rejected-card [reviewedAt]="reviewedAt()" [reason]="reason()" [error]="recaptureError()"
            [busy]="recapturing()" (recapture)="recapture.emit()" />
        }
        @if (status() === 'SUBMITTED') {
          <app-alert-banner variant="info" message="Vistoria enviada para aprovação. O dono da empresa vai aprovar ou recusar; se for recusada, você poderá fotografar de novo." />
        }
        @if (status() === 'APPROVED') {
          <app-alert-banner variant="success" [message]="'Vistoria aprovada' + (reviewedAt() ? ' em ' + reviewedAt() : '') + '. Estas fotos são o registro dela.'" />
        }
        @if (uploadError(); as message) {
          <app-alert-banner variant="error" [message]="message" />
        }

        <app-page-card class="lg:hidden" title="Andamento">
          <div class="space-y-3 p-4" data-progress>
            <p class="text-lg font-medium tabular-nums text-fg" role="status">{{ done() }} de {{ total() }} fotos</p>
            <app-unit-blocks [total]="total()" [on]="done()" aria-hidden="true" />
            @if (canCapture() && locationDenied()) {
              <div data-location-denied><app-alert-banner variant="warning" message="Localização não autorizada: as fotos ficam sem local e a hora continua registrada." /></div>
            }
          </div>
        </app-page-card>

        @for (group of groups(); track group.title) {
          <app-list-group [heading]="group.title" headInside flushTop>
            <span groupNote class="text-sm tabular-nums text-fg-muted">{{ group.done }} de {{ group.slots.length }}</span>
            <ul class="grid grid-cols-2 gap-3 px-card pb-2 sm:grid-cols-3 lg:grid-cols-4">
              @for (slot of group.slots; track slot.angle) {
                <li class="min-w-0">
                  <div class="relative">
                    @if (canCapture()) {
                      <button type="button" data-slot class="press relative block aspect-square w-full overflow-hidden rounded-inner bg-surface-muted focus-visible:outline-2 focus-visible:outline-primary-400 disabled:opacity-60"
                        [disabled]="uploading()" [attr.aria-label]="(slot.done ? 'Refazer foto: ' : 'Fotografar: ') + slot.label" (click)="open.emit(slot.angle)">
                        @if (slot.previewUrl || slot.signedUrl; as url) {
                          <img [src]="url" [alt]="slot.label" class="tile-in size-full object-cover" />
                        } @else {
                          <span class="grid size-full place-items-center p-2 text-center text-sm text-fg-muted">
                            <span class="grid justify-items-center gap-1"><app-icon name="camera" [size]="28" />{{ slot.done ? 'Foto enviada; não foi possível exibir agora' : slot.failure ? 'Não foi enviada' : 'Fotografar' }}</span>
                          </span>
                        }
                        @if (slot.uploading) {
                          <span class="absolute inset-0 grid place-content-center gap-2 bg-surface/85 p-2 text-sm text-fg">
                            {{ slot.phase === 'compressing' ? 'Preparando…' : 'Enviando…' }}
                            <span class="block h-1 w-20 overflow-hidden rounded-full bg-placeholder-fill"><span class="block h-full w-1/2 animate-pulse bg-primary-500 motion-reduce:animate-none"></span></span>
                          </span>
                        }
                      </button>
                      @if (canPickFromGallery()) {
                        <label class="absolute right-1.5 top-1.5 inline-flex size-11 cursor-pointer items-center justify-center rounded-full bg-surface/90 text-fg focus-within:ring-2 focus-within:ring-primary-600"
                          [attr.title]="'Escolher da galeria: ' + slot.label">
                          <app-icon name="image" [size]="20" />
                          <input type="file" accept="image/*" class="sr-only" [attr.aria-label]="'Escolher da galeria: ' + slot.label"
                            (change)="picked.emit({ event: $event, angle: slot.angle })" />
                        </label>
                      }
                    } @else {
                      <div class="aspect-square w-full overflow-hidden rounded-inner bg-surface-sunken">
                        @if (slot.previewUrl || slot.signedUrl; as url) {
                          <img [src]="url" [alt]="slot.label" class="size-full object-cover" />
                        } @else {
                          <span class="grid size-full place-items-center p-2 text-center text-sm text-fg-muted">{{ slot.done ? 'Foto enviada; não foi possível exibir agora' : 'Sem foto' }}</span>
                        }
                      </div>
                    }
                  </div>
                  <p class="mt-1.5 flex items-center gap-1.5 text-sm text-fg-soft">
                    @if (slot.done) { <app-icon name="check-circle" [size]="16" class="shrink-0 text-success-700 dark:text-emerald-300" /> }
                    <span class="truncate">{{ slot.label }}{{ slot.optional ? ' (opcional)' : '' }}</span>
                  </p>
                  @if (slot.failure) {
                    <p class="text-sm text-rose-700 dark:text-rose-300">Esta foto não foi enviada.</p>
                    @if (slot.canRetry && canCapture()) {
                      <button appButton="neutral" type="button" data-retry-upload class="mt-1 inline-flex min-h-11 w-full" [disabled]="uploading()" (click)="retry.emit(slot.angle)">
                        {{ uploading() ? 'Enviando…' : 'Enviar de novo' }}
                      </button>
                    }
                  }
                </li>
              }
            </ul>
          </app-list-group>
        }
      </div>

      <div class="min-w-0 space-y-stack lg:sticky lg:top-4">
        <app-page-card class="hidden lg:block" title="Andamento">
          <div class="space-y-3 px-6 pb-6">
            <p class="text-figure font-medium tabular-nums text-fg">{{ done() }} de {{ total() }}</p>
            <app-unit-blocks [total]="total()" [on]="done()" aria-hidden="true" />
            @if (canCapture()) {
              <p class="text-base text-fg-muted">Toque em um quadro para fotografar ou refazer.</p>
              @if (locationDenied()) {
                <app-alert-banner variant="warning" message="Localização não autorizada: as fotos ficam sem local e a hora continua registrada." />
              }
              @if (nextAngle(); as angle) {
                <button appButton type="button" full class="inline-flex min-h-12" [disabled]="uploading()" (click)="open.emit(angle)">
                  <app-icon name="camera" [size]="20" /> Próxima foto
                </button>
              }
            }
          </div>
        </app-page-card>

        @if (canCapture()) {
          <app-page-card title="Finalizar a vistoria">
            <div class="space-y-3 px-4 pb-4 sm:px-6 sm:pb-6">
              @if (total() === 0) {
                <p class="text-sm text-fg-muted">Esta vistoria não tem ângulos no roteiro, então não há o que fotografar.</p>
              } @else {
              @if (locationNote()) {
                <p data-location-note class="text-sm text-fg-muted">Cada foto guarda a hora e o local em que foi tirada, com o endereço aproximado.</p>
              }
              <app-form-field label="Hodômetro atual (km)" controlId="capture-odometer" [required]="true" [control]="odometerControl()"
                [messages]="odometerMessages()" [hint]="odometerHint()">
                <input appFieldControl data-odometer type="text" inputmode="numeric" autocomplete="off" enterkeyhint="done" placeholder="Ex.: 82109"
                  [formControl]="odometerControl()" class="min-h-12 w-full rounded-field border border-edge-field bg-surface px-3 text-base tabular-nums text-fg focus:outline-none focus:ring-2 focus:ring-primary-400" />
              </app-form-field>
              @if (missing().length) {
                <p data-missing-summary class="text-sm text-fg-muted">Faltam {{ missing().length }} fotos para finalizar.</p>
              }
              @if (submitError(); as message) { <app-alert-banner variant="error" [message]="message" /> }
              @if (complete()) {
                <p class="text-sm text-fg-muted">
                  Ao enviar, esta vistoria vai para aprovação do dono e você não poderá trocar as fotos — a menos que ela seja recusada.
                </p>
              }
              <button appButton type="button" full data-submit-inspection class="inline-flex min-h-12" [phase]="submitting() ? 'busy' : 'idle'"
                [disabled]="submitting() || !complete()" (click)="submitted.emit()">
                Finalizar e enviar
              </button>
              }
            </div>
          </app-page-card>
        }

        <app-list-group heading="Vistoria" headInside flushTop>
          <dl appKvList dense>
            <div><dt>Tipo</dt><dd>{{ kind() }}</dd></div>
            <div><dt>Carro</dt><dd>{{ car() }}</dd></div>
            <div><dt>Quem faz</dt><dd>{{ (inspection().driverName | personName) || 'A locadora' }}</dd></div>
          </dl>
        </app-list-group>
      </div>
    </div>

    @if (canCapture() && total() > 0) {
      <app-sticky-action-bar ariaLabel="Fotografar a vistoria" [noWayBack]="true"
        [actionLabel]="nextAngle() ? 'Fotografar' : 'Finalizar'" [actionDisabled]="uploading() || submitting()" (actionClick)="bar()">
        <span class="truncate text-base tabular-nums text-fg">{{ missing().length ? 'Faltam ' + missing().length + ' fotos' : 'Fotos completas' }}</span>
      </app-sticky-action-bar>
    }
  `,
  styles: `
    @media (prefers-reduced-motion: no-preference) {
      .tile-in {
        animation: tile-in 320ms var(--ease-ios) both;
      }
    }
    @keyframes tile-in {
      from {
        opacity: 0;
        transform: scale(1.06);
      }
    }
  `,
})
export class InspectionCaptureBoard {
  readonly inspection = input.required<Inspection>();
  readonly status = input.required<InspectionStatus>();
  readonly slots = input.required<readonly AngleSlot[]>();
  readonly done = input(0);
  readonly total = input(0);
  readonly missing = input.required<readonly AngleSlot[]>();
  readonly uploading = input(false);
  readonly canCapture = input(false);
  readonly canPickFromGallery = input(false);
  readonly locationNote = input(false);
  readonly locationDenied = input(false);
  readonly odometerControl = input.required<FormControl<string | null>>();
  readonly odometerMessages = input.required<Record<string, string>>();
  readonly odometerHint = input('');
  readonly submitting = input(false);
  readonly submitError = input<string | null>(null);
  readonly uploadError = input<string | null>(null);
  readonly reviewedAt = input<string | null>(null);
  readonly reason = input<string | null>(null);
  readonly recaptureError = input<string | null>(null);
  readonly recapturing = input(false);

  readonly open = output<string>();
  readonly picked = output<{ event: Event; angle: string }>();
  readonly retry = output<string>();
  readonly submitted = output<void>();
  readonly recapture = output<void>();

  protected readonly kind = computed(() => kindLabel(this.inspection().kind));
  protected readonly car = computed(
    () => [this.inspection().vehiclePlate, carName(this.inspection())].filter(Boolean).join(', ') || '—',
  );
  protected readonly nextAngle = computed(() => this.missing()[0]?.angle ?? null);
  protected readonly complete = computed(() => this.total() > 0 && this.missing().length === 0);

  protected readonly groups = computed(() => {
    const slots = this.slots();
    const detail = slots.some((s) => s.angle.includes('TIRE')) ? 'Pneus, motor e por dentro' : 'Detalhes';
    return [
      { title: 'Por fora', slots: slots.filter((s) => OUTSIDE.has(s.angle)) },
      { title: detail, slots: slots.filter((s) => !OUTSIDE.has(s.angle)) },
    ]
      .filter((g) => g.slots.length > 0)
      .map((g) => ({ ...g, done: g.slots.filter((s) => s.done).length }));
  });

  protected bar(): void {
    const angle = this.nextAngle();
    if (angle) this.open.emit(angle);
    else this.submitted.emit();
  }
}
