import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import type { InspectionStatus } from '../../../types/inspection.types';
import type { AngleFrame } from '../inspection-view';
import { InspectionPhotoStamp } from '../inspection-photo-stamp';

/** One line of "Resumo". */
export interface DetailField {
  readonly label: string;
  readonly value: string;
}

/**
 * `/vistorias/:id` for the DRIVER (owner's prototype "Motorista Vistorias", detail view):
 * status, the refusal and its redo, the summary, the photos sent and — once approved — the
 * report. Presentation only: `InspectionReview` loads everything, and photos and the report
 * open in the app's viewer (`DocumentPreviewService`) through it.
 */
@Component({
  selector: 'app-driver-inspection-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, AlertBanner, DefaultPageLayout, InspectionPhotoStamp],
  templateUrl: './driver-inspection-detail.html',
})
export class DriverInspectionDetail {
  readonly loading = input(false);
  readonly loadError = input<string | null>(null);
  readonly status = input<InspectionStatus>('PENDING');
  readonly statusLabel = input('');
  readonly chipClass = input('');
  readonly subtitle = input('');
  readonly fields = input<readonly DetailField[]>([]);
  readonly rejectionReason = input<string | null>(null);
  readonly frames = input<readonly AngleFrame[]>([]);
  readonly photosLoading = input(false);
  readonly photosError = input<string | null>(null);
  readonly photoSummary = input('');
  readonly canRetryPhotos = input(false);
  readonly pdfName = input('vistoria.pdf');
  readonly listLink = input('/vistorias');
  readonly captureLink = input<readonly string[]>([]);
  /** The refusal can be redone from here only when it is the vehicle's most recent inspection. */
  readonly canRedo = input<'yes' | 'no' | 'unknown' | null>(null);
  /** "deste carro" / "desta moto": a frase de refazer nomeia o veiculo da vistoria. */
  readonly thisVehicle = input('deste carro');

  readonly retry = output<void>();
  readonly retryPhotos = output<void>();
  readonly openPhoto = output<string>();
  readonly openReport = output<void>();
  readonly imageError = output<void>();
}
