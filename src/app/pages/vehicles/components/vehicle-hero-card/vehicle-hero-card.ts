import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { concatMap, from, map, switchMap, toArray } from 'rxjs';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
  ElementRef,
} from '@angular/core';
import { AlertBanner } from '../../../../components/alert-banner/alert-banner';
import { SpecStrip } from '../../../../components/core/spec-strip/spec-strip';
import {
  MAX_PHOTO_LABEL,
  PHOTO_ACCEPT,
} from '../../../../components/documents/document-file-rules';
import {
  checkVehiclePhotoSize,
  vehiclePhotoFormatError,
} from '../../../../components/vehicles/vehicle-photo-field/prepare-vehicle-photo';
import { ApiErrorService } from '../../../../services/api-error.service';
import { ImageCompressionService } from '../../../../services/image-compression.service';
import { recordRights } from '../../../../services/record-rights';
import { UiNext } from '../../../../services/ui-next.service';
import { VehiclesService } from '../../../../services/vehicles.service';
import { Vehicle, VehiclePhotoSource } from '../../../../types/vehicle.types';
import { VehicleDetailPhoto } from '../vehicle-detail-photo/vehicle-detail-photo';
import { VehicleIcon } from '../vehicle-icon/vehicle-icon';
import { VehicleTitle } from '../vehicle-title/vehicle-title';
import { heroSpecs } from './vehicle-hero.model';

/** A troca gravou a nova, mas a antiga não saiu. */
export const OLD_PHOTO_LEFT = 'A foto nova foi salva, mas a antiga não pôde ser removida.';

const CAMERA =
  'M5 7h1a2 2 0 0 0 2 -2a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2M9 13a3 3 0 1 0 6 0a3 3 0 0 0 -6 0';

/**
 * O herói do detalhe (pranchas VdCel e VdDesk, 19/12): foto, o carro com o ano (o `h1` da
 * página), a placa, o status e a faixa de dados, num cartão só.
 *
 * Sem foto nenhuma (nem anexo nem vistoria), a área vira a marcação de upload "Adicionar foto"
 * e envia o anexo PHOTO aqui mesmo; o carro vendido é só consulta e não ganha a marcação.
 * Foto que existe mas não baixou volta ao "Sem foto": enviar outra ali criaria um segundo PHOTO.
 */
@Component({
  selector: 'app-vehicle-hero-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, SpecStrip, VehicleDetailPhoto, VehicleIcon, VehicleTitle],
  host: { class: 'block min-w-0' },
  template: `
    <section
      data-vehicle-hero-card
      class="enter-up flex flex-col gap-4 rounded-2xl bg-surface p-3 pb-4
             next:h-full next:gap-0 next:overflow-hidden next:rounded-card next:p-0"
      aria-label="Carro"
    >
      @if (showPhoto() && photo(); as p) {
        <app-vehicle-detail-photo
          [vehicleId]="vehicle().id"
          [url]="p.url"
          [source]="p.source"
          [plate]="plate()"
          (failed)="photoFailed.emit()"
        />
      } @else if (canUpload()) {
        <button
          type="button"
          data-vehicle-no-photo
          data-photo-upload
          class="press flex h-[150px] next:h-54 next:lg:h-63 next:rounded-none next:-outline-offset-2 w-full flex-col items-center justify-center gap-2 rounded-xl
                 bg-surface-sunken text-fg cursor-pointer
                 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500
                 disabled:cursor-default disabled:opacity-60"
          aria-label="Adicionar foto do veículo"
          [disabled]="uploading()"
          (click)="picker.click()"
          (dragover)="$event.preventDefault()"
          (drop)="onDrop($event)"
        >
          <svg
            class="h-[30px] w-[30px] text-fg-muted"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path [attr.d]="camera" />
          </svg>
          <b class="text-base font-semibold">{{
            uploading() ? 'Enviando a foto…' : 'Adicionar foto'
          }}</b>
          <small class="text-sm text-fg-muted">Toque para enviar<span class="pointer-coarse:hidden"> ou arraste a imagem</span></small>
          <small class="text-xs text-fg-subtle">JPG, PNG ou WebP, até {{ maxLabel }}</small>
        </button>
      } @else {
        <div
          data-vehicle-no-photo
          class="flex h-28 next:h-54 next:lg:h-63 next:rounded-none flex-col items-center justify-center gap-1 rounded-xl bg-surface-sunken text-fg-muted"
        >
          <app-vehicle-icon name="car" [size]="28" />
          <span class="text-sm">Sem foto</span>
        </div>
      }
      <input
        #picker
        type="file"
        class="hidden"
        data-photo-input
        [accept]="accept"
        (change)="onPicked($event)"
      />
      @if (!next()) {
        <div class="flex flex-col gap-2.5 px-1">
          <!-- Celular (VdCel): título, placa e status no cartão; no computador, no cabeçalho. -->
          <app-vehicle-title
            class="flex flex-col gap-2.5 lg:hidden"
            [vehicle]="vehicle()"
            [sold]="sold()"
          />
          <p class="m-0 text-sm text-fg-muted">{{ subtitle() }}</p>
        </div>
      }
      @if (uploading() && !canUpload()) {
        <p
          class="m-0 px-1 next:px-card next:pt-4 text-sm text-fg-muted"
          role="status"
          data-photo-replacing
        >
          Enviando a foto nova…
        </p>
      }
      @if (uploadError(); as message) {
        <app-alert-banner class="next:px-card next:pt-4" variant="error" [message]="message" />
      }
      <app-spec-strip
        class="px-1 next:my-auto next:p-card"
        ariaLabel="Dados do carro"
        [items]="specs()"
      />
    </section>
  `,
})
export class VehicleHeroCard {
  private readonly vehicles = inject(VehiclesService);
  private readonly compression = inject(ImageCompressionService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  readonly vehicle = input.required<Vehicle>();
  readonly sold = input(false);
  /** A foto que o backend resolveu (anexo PHOTO ou frente da vistoria); `null` sem nenhuma. */
  readonly photo = input<{ url: string; source: VehiclePhotoSource } | null>(null);
  /** `false` também quando a foto existe mas não baixou. */
  readonly showPhoto = input(false);
  /** Placa formatada, para o nome acessível da foto. */
  readonly plate = input.required<string>();

  readonly photoFailed = output<void>();
  /** O anexo PHOTO foi gravado: a página relê os anexos e a foto. */
  readonly photoAdded = output<void>();

  protected readonly next = inject(UiNext).on;
  protected readonly camera = CAMERA;
  protected readonly accept = PHOTO_ACCEPT;
  protected readonly maxLabel = MAX_PHOTO_LABEL;
  protected readonly uploading = signal(false);
  protected readonly uploadError = signal<string | null>(null);

  protected readonly specs = computed(() => heroSpecs(this.vehicle()));
  protected readonly subtitle = computed(() => {
    const v = this.vehicle();
    return [v.color, `${v.yearManufacture}/${v.yearModel}`].filter(Boolean).join(' · ');
  });
  private readonly can = recordRights('VEHICLES');
  protected readonly canUpload = computed(
    () => !this.sold() && this.photo() === null && this.can.change(),
  );
  private readonly picker = viewChild.required<ElementRef<HTMLInputElement>>('picker');

  /**
   * "Trocar foto" do menu de 3 pontos. Abre o seletor no mesmo toque (o navegador exige o gesto).
   * Carro vendido é só consulta.
   */
  pickPhoto(): void {
    if (this.sold() || this.uploading()) return;
    this.picker().nativeElement.click();
  }

  /** A compressão é assíncrona: emitir depois de sair da tela lançaria NG0953. */
  private destroyed = false;

  constructor() {
    this.destroyRef.onDestroy(() => (this.destroyed = true));
  }

  protected async onPicked(event: Event): Promise<void> {
    const target = event.target as HTMLInputElement;
    const file = target.files?.[0];
    // Zera antes de qualquer retorno: escolher o mesmo arquivo de novo precisa disparar `change`.
    target.value = '';
    if (file) await this.send(file);
  }

  /** "arraste a imagem": o mesmo envio do seletor, com o arquivo solto na área. */
  protected async onDrop(event: DragEvent): Promise<void> {
    event.preventDefault();
    const file = event.dataTransfer?.files?.[0];
    if (file) await this.send(file);
  }

  private async send(file: File): Promise<void> {
    if (this.uploading() || this.sold()) return;
    const formatError = vehiclePhotoFormatError(file);
    if (formatError) {
      this.uploadError.set(formatError);
      return;
    }
    const replacing = this.photo() !== null;
    this.uploadError.set(null);
    this.uploading.set(true);
    // O mesmo preparo do campo do formulário (compressão e teto), num lugar só.
    const prepared = checkVehiclePhotoSize(await this.compression.compress(file));
    if (this.destroyed) return;
    if (!prepared.ok) {
      this.uploading.set(false);
      this.uploadError.set(prepared.error);
      return;
    }
    this.vehicles
      .uploadDocument(this.vehicle().id, 'PHOTO', prepared.file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        // Só a TROCA limpa: a primeira foto não tem outro PHOTO para remover.
        next: (doc) => (replacing ? this.removeOtherPhotos(doc.id) : this.finish(null)),
        error: (err: HttpErrorResponse) => {
          this.uploading.set(false);
          this.uploadError.set(this.apiErrors.messageFor(err, 'Não foi possível enviar a foto.'));
        },
      });
  }

  /** A foto nova está gravada: a página relê anexos e foto, com ou sem aviso da limpeza. */
  private finish(warning: string | null): void {
    this.uploading.set(false);
    this.uploadError.set(warning);
    this.photoAdded.emit();
  }

  /**
   * TROCA: a nova já foi gravada; só então os outros anexos PHOTO saem, como no formulário.
   * Se a leitura ou uma remoção falhar, a foto nova continua valendo e o cartão diz que a
   * antiga ficou: o card de documentos ainda a mostra e oferece remover.
   */
  private removeOtherPhotos(keepId: string): void {
    const id = this.vehicle().id;
    this.vehicles
      .listDocuments(id)
      .pipe(
        map((docs) =>
          (Array.isArray(docs) ? docs : [])
            .filter((d) => d.kind === 'PHOTO' && d.id !== keepId)
            .map((d) => d.id),
        ),
        switchMap((ids) =>
          from(ids).pipe(
            concatMap((docId) => this.vehicles.deleteDocument(id, docId)),
            toArray(),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => this.finish(null),
        error: () => this.finish(OLD_PHOTO_LEFT),
      });
  }
}
