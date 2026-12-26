import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { Button } from '../../../components/core/button/button';
import { DockActionOffer } from '../../../components/core/dock/dock.store';
import { Icon } from '../../../components/core/icon/icon';
import { IconRow } from '../../../components/core/icon-row/icon-row';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { ListGroup } from '../../../components/core/list-group/list-group';
import { PaintedCard } from '../../../components/core/painted-card/painted-card';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { NotesPanel } from '../../../components/notes/notes-panel';
import { PersonNamePipe } from '../../../pipes/person-name.pipe';
import type { Inspection, InspectionStatus } from '../../../types/inspection.types';
import { AngleFrame, formatKm, kindLabel } from '../inspection-view';

/**
 * Detalhes da vistoria no visual novo (dono e gerente): a foto aberta grande com a hora e o local,
 * as fotos com os mesmos dados no canto, a decisão, o hodômetro e a ficha. Só desenha; ler, aprovar,
 * recusar, abrir a foto e o laudo continuam na página.
 */
@Component({
  selector: 'app-inspection-review-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner, Button, DockActionOffer, FieldControl, FormField, Icon, IconRow, KvList, ListGroup,
    NotesPanel, PaintedCard, PersonNamePipe, ReactiveFormsModule, RouterLink,
  ],
  host: { class: 'block' },
  template: `
    @let current = inspection();
    <div class="grid items-start gap-stack lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_23.75rem]">
      <div class="min-w-0 space-y-stack">
        @if (status() === 'REJECTED') {
          <app-painted-card tone="dark" data-rejected-strip role="alert">
            <p class="text-base font-semibold">Vistoria recusada. O motorista precisa refazer.</p>
            @if (rejectedReason(); as reason) {
              <p data-rejection-reason class="text-base wrap-anywhere">Motivo: {{ reason }}</p>
            }
          </app-painted-card>
        }
        @if (status() === 'PENDING') {
          <app-alert-banner variant="info" [message]="pendingMessage()" />
          @if (current.kind === 'FLEET' && captureLink(); as link) {
            <a appButton="neutral" data-continue class="inline-flex min-h-12 px-5" [routerLink]="link">
              Continuar vistoria
            </a>
          }
        }

        @if (hero(); as shot) {
          <section class="space-y-3 rounded-card bg-surface p-3 sm:p-4" aria-label="Foto aberta" data-hero>
            <div class="relative overflow-hidden rounded-inner bg-surface-sunken">
              <button type="button" class="block aspect-[4/3] w-full sm:aspect-video" [attr.aria-label]="'Ampliar foto: ' + shot.label"
                (click)="openPhoto.emit(shot.angle)">
                <img [src]="shot.signedUrl" [alt]="'Foto da vistoria: ' + shot.label" class="hero-in size-full object-cover"
                  (error)="imageError.emit()" />
              </button>
              <span class="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-black/80 to-transparent px-4 pb-3 pt-10 text-sm text-white">
                @if (shot.when; as when) { <span class="block tabular-nums">{{ when }}</span> }
                @if (shot.where; as where) { <span class="block truncate">{{ where }}</span> }
              </span>
              @if (shots().length > 1) {
                <span class="absolute right-2 top-2 flex gap-2">
                  <button type="button" class="press grid size-11 place-items-center rounded-full bg-black/60 text-white" aria-label="Foto anterior" (click)="step(-1)">
                    <app-icon name="chevron-left" [size]="20" />
                  </button>
                  <button type="button" class="press grid size-11 place-items-center rounded-full bg-black/60 text-white" aria-label="Próxima foto" (click)="step(1)">
                    <app-icon name="chevron-right" [size]="20" />
                  </button>
                </span>
              }
            </div>
            <div class="flex items-baseline justify-between gap-3 px-1" aria-live="polite">
              <h2 class="text-lg font-medium text-fg">{{ shot.label }}</h2>
              <span class="shrink-0 text-sm tabular-nums text-fg-muted">{{ position() }} de {{ shots().length }}</span>
            </div>
            @if (shot.when || shot.where) {
              <div class="grid gap-3 sm:grid-cols-2">
                @if (shot.when; as when) {
                  <app-icon-row icon="clock" [title]="when" detail="Hora registrada pelo aparelho" />
                }
                @if (shot.where; as where) {
                  <app-icon-row icon="map-pin" [title]="where" [warning]="shot.whereMissing">
                    @if (shot.mapUrl; as url) {
                      <a data-photo-map class="inline-flex min-h-11 items-center text-sm font-medium text-primary-700 dark:text-primary-400"
                        [href]="url" target="_blank" rel="noopener noreferrer">Ver no mapa</a>
                    }
                  </app-icon-row>
                }
              </div>
            }
          </section>
        }

        <app-list-group [heading]="galleryTitle()" headInside flushTop data-card="photos">
          <div class="space-y-3 px-card pb-2">
            @if (loadingPhotos() && !frames().length) {
              <div data-photos-skeleton class="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-hidden="true">
                @for (n of [1, 2, 3, 4]; track n) { <div class="aspect-square animate-pulse rounded-inner bg-placeholder-fill motion-reduce:animate-none"></div> }
              </div>
              <p class="sr-only" role="status">Carregando as fotos da vistoria…</p>
            }
            @if (frames().length) {
              <p data-photo-summary class="text-sm text-fg-muted">{{ photoSummary() }}</p>
              <ul class="grid grid-cols-2 gap-3 sm:grid-cols-4">
                @for (frame of frames(); track frame.angle; let i = $index) {
                  <li class="tile-in min-w-0" [style.--i]="i">
                    @if (frame.hasPhoto && frame.signedUrl) {
                      <button type="button" data-frame="photo" [attr.aria-label]="'Ampliar foto: ' + frame.label" (click)="openPhoto.emit(frame.angle)"
                        class="press relative block aspect-square w-full overflow-hidden rounded-inner bg-surface-sunken focus-visible:outline-2 focus-visible:outline-primary-400">
                        <img [src]="frame.signedUrl" [alt]="'Foto da vistoria: ' + frame.label" loading="lazy" class="size-full object-cover" (error)="imageError.emit()" />
                        @if (frame.when || frame.where) {
                          <span class="absolute inset-x-0 bottom-0 bg-black/65 px-2 py-1 text-left text-xs text-white">
                            @if (frame.when; as when) { <span data-photo-when class="block truncate tabular-nums">{{ when }}</span> }
                            @if (frame.where; as where) { <span data-photo-where class="block truncate" [class.text-amber-300]="frame.whereMissing">{{ where }}</span> }
                          </span>
                        }
                      </button>
                    } @else {
                      <div data-frame="empty" class="grid aspect-square w-full place-items-center rounded-inner bg-surface-sunken text-fg-faint">
                        <app-icon name="camera" [size]="28" />
                      </div>
                    }
                    <span class="mt-1.5 block truncate text-sm text-fg-soft">{{ frame.label }}</span>
                  </li>
                }
              </ul>
              @if (photoLocationEnabled()) {
                <p data-photo-stamp-caption class="text-sm text-fg-muted text-pretty">
                  O local é o endereço aproximado da localização do aparelho no instante da foto. Se o motorista não permitir a
                  localização, a foto fica sem local e a hora continua registrada.
                </p>
              }
            }
            @if (!loadingPhotos() && unavailable().length > 0) {
              <app-alert-banner variant="warning" [message]="unavailableMessage()" />
            }
            @if (expired()) {
              <app-alert-banner variant="warning" message="Os links das fotos expiraram. Recarregue a página para vê-las." />
            }
            @if (photosError(); as message) { <app-alert-banner variant="error" [message]="message" /> }
            @if (canRetryPhotos()) {
              <button appButton="neutral" type="button" data-retry-photos class="inline-flex min-h-12 px-5" (click)="retryPhotos.emit()">
                Tentar carregar as fotos de novo
              </button>
            }
          </div>
        </app-list-group>
      </div>

      <div class="min-w-0 space-y-stack">
        @if (canDecide()) {
          <app-list-group heading="Sua decisão" headInside flushTop data-card="decision">
            <div data-decision class="space-y-4 px-card pb-2">
              <p class="text-base text-pretty text-fg-muted">
                Confira as {{ expectedTotal() }} fotos e o hodômetro. Se recusar, o motorista é avisado e refaz a vistoria inteira.
              </p>
              @if (rejecting()) {
                <app-form-field label="Motivo da recusa" controlId="reject-reason" [required]="true" [control]="reasonControl()"
                  [messages]="reasonMessages()" hint="É o que o motorista vai ler para saber o que refazer.">
                  <textarea appFieldControl data-reject-reason rows="3" maxlength="1000" [formControl]="reasonControl()"
                    placeholder="Ex.: foto do hodômetro desfocada, refaça com o painel aceso."
                    class="w-full rounded-field border border-edge-field bg-surface px-3 py-2.5 text-base text-fg focus:outline-none focus:ring-2 focus:ring-primary-400"></textarea>
                </app-form-field>
              }
              @if (decisionError(); as message) { <app-alert-banner variant="error" [message]="message" /> }
              <div class="flex flex-wrap gap-2">
                @if (rejecting()) {
                  <button appButton="danger" type="button" data-reject class="inline-flex min-h-12 px-5" [disabled]="deciding()" (click)="reject.emit()">
                    Recusar e pedir nova vistoria
                  </button>
                  <button appButton="neutral" type="button" data-cancel-reject class="inline-flex min-h-12 px-5" [disabled]="deciding()" (click)="cancelReject.emit()">
                    Voltar
                  </button>
                } @else {
                  <button appButton="positive" type="button" data-approve class="inline-flex min-h-12 px-5" appDockAction="Aprovar vistoria"
                    [phase]="deciding() ? 'busy' : 'idle'" [disabled]="approveBlocked() || deciding()"
                    [attr.aria-describedby]="approveBlocked() ? 'approve-note' : null" (click)="approve.emit()">
                    <app-icon name="check" [size]="20" /> Aprovar vistoria
                  </button>
                  <button appButton="neutral" type="button" data-start-reject class="inline-flex min-h-12 px-5" [disabled]="deciding()" (click)="startReject.emit()">
                    <app-icon name="close" [size]="20" /> Recusar
                  </button>
                }
              </div>
              @if (!rejecting() && approveBlocked()) {
                <p id="approve-note" data-approve-note class="text-sm text-fg-muted">
                  Aprovar fica disponível quando as {{ expectedTotal() }} fotos e o hodômetro estiverem enviados.
                </p>
              }
            </div>
          </app-list-group>
        }

        @if (status() === 'APPROVED') {
          <app-list-group heading="Laudo" headInside flushTop data-pdf-card>
            <div class="space-y-3 px-card pb-2">
              <app-icon-row icon="file" [title]="pdfName()"
                [detail]="'Gerado a partir das ' + expectedTotal() + ' fotos' + (photoLocationEnabled() ? ', com hora e local de cada uma.' : '.')" />
              <button appButton type="button" data-view-pdf class="inline-flex min-h-12 px-5" (click)="openReport.emit()">Ver PDF</button>
            </div>
          </app-list-group>
        }

        <app-list-group heading="Hodômetro" headInside flushTop data-card="odometer">
          <div class="px-card pb-1" data-field="odometer">
            @if (km(); as value) {
              <p data-odometer-value class="text-figure font-medium tabular-nums text-fg">{{ value }}</p>
            } @else {
              <p data-odometer-value class="text-base text-fg-muted">Aguardando o motorista</p>
            }
          </div>
          <dl appKvList dense>
            @if (previousKm(); as previous) { <div><dt>Último registro</dt><dd class="tabular-nums">{{ previous }}</dd></div> }
            @if (drivenKm(); as driven) { <div><dt>Rodou desde então</dt><dd class="tabular-nums">{{ driven }}</dd></div> }
          </dl>
        </app-list-group>

        <app-list-group heading="Vistoria" headInside flushTop data-card="facts">
          <dl appKvList dense data-summary>
            <div><dt>Tipo</dt><dd>{{ kind() }}</dd></div>
            <div><dt>Motorista</dt><dd data-field="driver">{{ (current.driverName | personName) || '—' }}</dd></div>
            <div><dt>Telefone</dt><dd data-field="phone" class="tabular-nums">{{ phone() ?? '—' }}</dd></div>
            <div><dt>Cor e ano</dt><dd data-field="color-year">{{ colorYear() ?? '—' }}</dd></div>
            <div><dt>Veículo</dt><dd data-field="vehicle">{{ vehicleLine() }}</dd></div>
            <div>
              <dt>Aluguel</dt>
              <dd data-field="rental">
                @if (current.rentalId; as rental) {
                  <a data-rental-link class="font-medium text-primary-700 dark:text-primary-400" [routerLink]="['/alugueis', rental]">Ver aluguel</a>
                } @else {
                  Vistoria de frota, sem aluguel.
                }
              </dd>
            </div>
          </dl>
        </app-list-group>

        <app-notes-panel linkType="INSPECTION" defaultKind="COMPLAINT" [linkId]="current.id" [linkLabel]="plate() ?? ''" />
      </div>
    </div>
  `,
  styles: `
    @media (prefers-reduced-motion: no-preference) {
      .hero-in {
        animation: hero-in 320ms var(--ease-ios) both;
      }
      .tile-in {
        animation: tile-in 320ms var(--ease-ios) both;
        animation-delay: calc(min(var(--i), 12) * 30ms);
      }
    }
    @keyframes hero-in {
      from {
        opacity: 0;
      }
    }
    @keyframes tile-in {
      from {
        opacity: 0;
        transform: translateY(8px);
      }
    }
  `,
})
export class InspectionReviewBoard {
  readonly inspection = input.required<Inspection>();
  readonly status = input.required<InspectionStatus>();
  readonly frames = input.required<AngleFrame[]>();
  readonly unavailable = input.required<AngleFrame[]>();
  readonly loadingPhotos = input(false);
  readonly photosError = input<string | null>(null);
  readonly photoSummary = input('');
  readonly photoLocationEnabled = input(false);
  readonly canRetryPhotos = input(false);
  readonly expired = input(false);
  readonly expectedTotal = input.required<number>();
  readonly galleryTitle = input.required<string>();
  readonly canDecide = input(false);
  readonly rejecting = input(false);
  readonly deciding = input(false);
  readonly approveBlocked = input(true);
  readonly decisionError = input<string | null>(null);
  readonly reasonControl = input.required<FormControl<string>>();
  readonly reasonMessages = input.required<Record<string, string>>();
  readonly rejectedReason = input<string | null>(null);
  readonly pendingMessage = input('');
  readonly pdfName = input('');
  /** `null` for who does not take photos of an inspection. */
  readonly captureLink = input.required<string[] | null>();
  readonly plate = input<string | null>(null);
  readonly vehicle = input<string | null>(null);
  readonly colorYear = input<string | null>(null);
  readonly phone = input<string | null>(null);

  readonly openPhoto = output<string>();
  readonly openReport = output<void>();
  readonly retryPhotos = output<void>();
  readonly imageError = output<void>();
  readonly approve = output<void>();
  readonly startReject = output<void>();
  readonly cancelReject = output<void>();
  readonly reject = output<void>();

  /** As fotos que dá para abrir: são elas que as setas percorrem. */
  protected readonly shots = computed(() => this.frames().filter((f) => f.hasPhoto && f.signedUrl));
  private readonly index = linkedSignal({ source: () => this.inspection().id, computation: () => 0 });
  protected readonly position = computed(() => Math.min(this.index(), this.shots().length - 1) + 1);
  protected readonly hero = computed(() => this.shots()[this.position() - 1] ?? null);

  protected readonly kind = computed(() => kindLabel(this.inspection().kind));
  protected readonly km = computed(() => formatKm(this.inspection().odometerKm));
  protected readonly previousKm = computed(() => formatKm(this.inspection().previousOdometerKm));
  protected readonly drivenKm = computed(() => formatKm(this.inspection().kmDriven));
  protected readonly vehicleLine = computed(() => [this.plate(), this.vehicle()].filter(Boolean).join(', ') || '—');
  protected readonly unavailableMessage = computed(() => {
    const names = this.unavailable().map((f) => f.label);
    return `Não foi possível carregar ${names.length === 1 ? 'a foto' : 'as fotos'} de: ${names.join(', ')}. Esta foto está salva — tente de novo.`;
  });

  protected step(by: number): void {
    const count = this.shots().length;
    this.index.set((this.position() - 1 + by + count) % count);
  }
}
