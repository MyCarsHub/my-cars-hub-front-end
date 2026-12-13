import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { defaultPointsForSeverity } from '../../utils/status-maps';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import { ApiErrorService } from '../../services/api-error.service';
import { clearServerErrors } from '../../services/api-error';
import { NotificationService } from '../../services/notification.service';
import { applyPtBrMoneyMaskToControl } from '../../utils/ptbr-money-mask';
import { formatPtBrMoney } from '../../utils/ptbr-number';
import { ptBrMoneyCents, ptBrMoneyValidator } from '../../utils/validators/ptbr-money.validator';
import { FinesService } from '../../services/fines.service';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import {
  CreateFineRequest,
  Fine,
  FineRentalSuggestion,
  FineRentalSummary,
  FINE_SEVERITY_OPTIONS,
  FINE_STATUS_OPTIONS,
  FineSeverity,
  FineStatus,
  UpdateFineRequest,
} from '../../types/fine.types';
import { VehicleListItem } from '../../types/vehicle.types';
import { ExpensePaidBy, EXPENSE_PAID_BY_DEFAULT, paidByOrDefault } from '../../types/expense-paid-by.types';
import { PaidByField } from '../../components/paid-by/paid-by-field';
import { DriverListItem } from '../../types/driver.types';
import { VehicleLabelPipe } from '../../pipes/vehicle-label.pipe';
import { PlatePipe } from '../../pipes/plate.pipe';
import { PersonNamePipe } from '../../pipes/person-name.pipe';
import { FineRentalField, FineRentalMode } from './fine-rental-field';
import { FineOriginCard } from './fine-origin-card';

const SEVERITY_VALUES: FineSeverity[] = ['LEVE', 'MEDIA', 'GRAVE', 'GRAVISSIMA'];
const STATUS_VALUES: FineStatus[] = ['PENDING', 'PAID', 'CONTESTED', 'CANCELED'];

@Component({
  selector: 'app-fine-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PersonNamePipe, PlatePipe, VehicleLabelPipe, ReactiveFormsModule, DefaultPageLayout, PageCard, AlertBanner, FormField, FieldControl, PaidByField, FineRentalField, FineOriginCard],
  templateUrl: './fine-form.html',
})
export class FineForm implements OnInit {
  private readonly finesService = inject(FinesService);
  private readonly vehiclesService = inject(VehiclesService);
  private readonly driverService = inject(DriverService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly severityOptions = FINE_SEVERITY_OPTIONS.filter((o) => o.value !== '');
  protected readonly statusOptions = FINE_STATUS_OPTIONS.filter((o) => o.value !== '');

  protected readonly editingId = signal<string | null>(null);
  protected readonly isEdit = computed(() => this.editingId() !== null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly vehicles = signal<VehicleListItem[]>([]);
  protected readonly drivers = signal<DriverListItem[]>([]);

  /** Copy overrides per validator key for the `app-form-field` message resolver. */
  protected readonly vehicleMessages: Readonly<Record<string, string>> = {
    required: 'Selecione um veículo.',
  };
  protected readonly descriptionMessages: Readonly<Record<string, string>> = {
    required: 'Informe a descrição da infração.',
  };
  protected readonly infractionDateMessages: Readonly<Record<string, string>> = {
    required: 'Informe a data/hora da infração.',
  };
  protected readonly amountMessages: Readonly<Record<string, string>> = {
    required: 'Informe um valor maior que zero.',
    min: 'Informe um valor maior que zero.',
    moneyFormat: 'Informe um valor válido (ex.: 1.200,00).',
  };

  protected readonly form = this.fb.nonNullable.group({
    vehicleId: ['', [Validators.required]],
    driverId: [''],
    /** FEAT-0592 — '' = sem aluguel; pré-selecionado pela sugestão do servidor. */
    rentalId: [''],
    infractionCode: ['', [Validators.maxLength(20)]],
    description: ['', [Validators.required, Validators.maxLength(300)]],
    infractionDate: ['', [Validators.required]],
    location: ['', [Validators.maxLength(200)]],
    // TEXTO pt-BR no form (máscara de milhar ao digitar), centavos no payload.
    amountReais: ['', [ptBrMoneyValidator({ minCents: 1 })]],
    points: [null as number | null],
    severity: ['MEDIA' as FineSeverity, [Validators.required]],
    dueDate: [''],
    status: ['PENDING' as FineStatus, [Validators.required]],
    paidDate: [''],
    notes: [''],
    paidBy: [EXPENSE_PAID_BY_DEFAULT as ExpensePaidBy],
  });

  /** Edição: a multa como veio (card Origem só leitura e o aluguel gravado). */
  protected readonly saved = signal<Fine | null>(null);
  protected readonly savedRental = computed<FineRentalSummary | null>(
    () => this.saved()?.rental ?? null,
  );
  /** Carro e hora que o campo Aluguel usa para pedir a sugestão. */
  protected readonly vehicleIdValue = toSignal(this.form.controls.vehicleId.valueChanges, {
    initialValue: '',
  });
  protected readonly infractionAt = toSignal(this.form.controls.infractionDate.valueChanges, {
    initialValue: '',
  });
  private readonly driverValue = toSignal(this.form.controls.driverId.valueChanges, {
    initialValue: '',
  });
  private readonly suggestion = signal<FineRentalSuggestion | null>(null);
  /** De onde veio o motorista: a dica fica enquanto ele é o da sugestão. */
  protected readonly driverHint = computed(() => {
    const sug = this.suggestion();
    const driver = this.driverValue();
    return sug?.driverId && driver === sug.driverId
      ? 'Sugerido pelo aluguel com o carro na data. Dá para trocar.'
      : '';
  });

  /** De onde veio o aluguel do campo: decide o que o PUT/POST manda (`rentalChange`). */
  private rentalMode: FineRentalMode = 'server';
  /**
   * O motorista que o PRÓPRIO formulário pôs (sugestão ou aluguel escolhido). Enquanto o
   * campo ainda tem esse valor, ele é do formulário e acompanha a próxima sugestão — inclusive
   * voltando a vazio. Escolhido à mão (outro valor), fica.
   */
  private autoDriverId: string | null = null;

  protected onRentalSuggested(sug: FineRentalSuggestion | null): void {
    this.suggestion.set(sug);
    this.followDriver(sug?.driverId ?? null);
  }

  /** O usuário trocou o aluguel: o motorista passa a ser o desse aluguel. */
  protected onRentalPicked(rental: FineRentalSummary | null): void {
    if (rental?.driverId) {
      this.form.controls.driverId.setValue(rental.driverId);
      this.autoDriverId = rental.driverId;
    }
  }

  protected onRentalMode(mode: FineRentalMode): void {
    this.rentalMode = mode;
  }

  private followDriver(next: string | null): void {
    const driver = this.form.controls.driverId;
    const ownedByForm = driver.value === '' || driver.value === this.autoDriverId;
    if (!ownedByForm) return;
    driver.setValue(next ?? '');
    this.autoDriverId = next;
  }

  ngOnInit(): void {
    this.vehiclesService.list({ size: 500, sort: 'plate_asc' }).subscribe({
      next: (res) => this.vehicles.set(res.content ?? []),
      error: () => this.vehicles.set([]),
    });
    this.driverService.list({ size: 500, sort: 'name_asc' }).subscribe({
      next: (res) => this.drivers.set(res.content ?? []),
      error: () => this.drivers.set([]),
    });

    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.editingId.set(id);
      this.load(id);
      this.form.controls.vehicleId.disable();
    }
  }

  private load(id: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.finesService.getOne(id).subscribe({
      next: (f) => {
        this.saved.set(f);
        this.form.patchValue({
          vehicleId: f.vehicleId,
          driverId: f.driverId ?? '',
          rentalId: f.rentalId ?? '',
          infractionCode: f.infractionCode ?? '',
          description: f.description,
          infractionDate: this.isoToInputDateTime(f.infractionDate),
          location: f.location ?? '',
          amountReais: formatPtBrMoney(f.amountCents),
          points: f.points,
          severity: f.severity,
          dueDate: f.dueDate ?? '',
          status: f.status,
          paidDate: f.paidDate ?? '',
          notes: f.notes ?? '',
          paidBy: paidByOrDefault(f.paidBy),
        });
        this.loading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(this.apiErrors.messageFor(err, 'Multa não encontrada.'));
        this.loading.set(false);
      },
    });
  }

  /**
   * Máscara de milhar DURANTE a digitação (FIX-0261), no mesmo padrão do
   * diálogo de venda. O controle guarda TEXTO pt-BR e o submit converte com
   * `ptBrMoneyCents` — os CENTAVOS enviados à API não mudam.
   */
  protected onMoneyInput(event: Event): void {
    applyPtBrMoneyMaskToControl(event, this.form.controls.amountReais);
  }

  /**
   * Preenche os pontos ao TROCAR a gravidade, quando o campo está vazio.
   *
   * Sozinho isto não cumpre a promessa do campo: quem aceita a gravidade padrão
   * (`MEDIA`) nunca dispara `(change)`. Por isso a mesma regra roda de novo no
   * `submit` — ver `pointsToSave`. Aqui ela existe para o usuário VER o número
   * aparecer, não para garanti-lo.
   */
  protected onSeverityChange(): void {
    if (this.form.controls.points.value != null) return;
    const fallback = defaultPointsForSeverity(this.form.controls.severity.value);
    if (fallback != null) {
      this.form.controls.points.setValue(fallback);
    }
  }

  /**
   * FIX-0437 — o que de fato cumpre "preenchido pela gravidade se vazio".
   *
   * Roda no salvamento, então vale independentemente de o usuário ter tocado no
   * select. Um `0` digitado à mão é PRESERVADO (`??` só troca `null`/`undefined`):
   * zero é uma escolha, vazio é a ausência de escolha.
   */
  private pointsToSave(points: number | null, severity: FineSeverity): number | null {
    return points ?? defaultPointsForSeverity(severity);
  }

  protected submit(): void {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('Verifique os campos destacados e tente novamente.');
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    clearServerErrors(this.form);
    const raw = this.form.getRawValue();
    const amountCents = ptBrMoneyCents(raw.amountReais) ?? 0;

    if (this.isEdit()) {
      const payload: UpdateFineRequest = {
        driverId: raw.driverId || null,
        infractionCode: raw.infractionCode?.trim() || null,
        description: raw.description.trim(),
        infractionDate: this.infractionDateToSave(raw.infractionDate),
        location: raw.location?.trim() || null,
        amountCents,
        points: this.pointsToSave(raw.points ?? null, raw.severity),
        severity: raw.severity,
        dueDate: raw.dueDate || null,
        status: raw.status,
        paidDate: raw.paidDate || null,
        notes: raw.notes?.trim() || null,
        paidBy: raw.paidBy,
        ...this.rentalChange(raw.rentalId),
      };
      this.finesService.update(this.editingId()!, payload).subscribe({
        next: (f) => this.onSaved(f.id),
        error: (err: HttpErrorResponse) => this.handleError(err),
      });
    } else {
      const payload: CreateFineRequest = {
        vehicleId: raw.vehicleId,
        driverId: raw.driverId || null,
        infractionCode: raw.infractionCode?.trim() || null,
        description: raw.description.trim(),
        infractionDate: this.inputDateTimeToIso(raw.infractionDate),
        location: raw.location?.trim() || null,
        amountCents,
        points: this.pointsToSave(raw.points ?? null, raw.severity),
        severity: raw.severity,
        dueDate: raw.dueDate || null,
        status: raw.status,
        paidDate: raw.paidDate || null,
        notes: raw.notes?.trim() || null,
        paidBy: raw.paidBy,
        ...this.rentalOnCreate(raw.rentalId),
      };
      this.finesService.create(payload).subscribe({
        next: (f) => this.onSaved(f.id),
        error: (err: HttpErrorResponse) => this.handleError(err),
      });
    }
  }

  /**
   * Edição (FEAT-0592). Só a escolha do usuário e a sugestão aplicada viram `rentalId`;
   * "Sem aluguel" escolhido com vínculo gravado vira `unlinkRental`. O vínculo intocado, uma
   * sugestão que falhou e a importada sem hora não mandam nada: o servidor mantém ou religa
   * pela data (e desliga a importada sem hora, a mesma regra do `FineRentalResolver`).
   */
  private rentalChange(rentalId: string): Pick<UpdateFineRequest, 'rentalId' | 'unlinkRental'> {
    if (this.rentalMode === 'user') {
      if (rentalId) return { rentalId };
      return this.saved()?.rentalId ? { unlinkRental: true } : {};
    }
    if (this.rentalMode === 'suggested' && rentalId) return { rentalId };
    return {};
  }

  /**
   * Cadastro (FEAT-0607). Um aluguel no campo vai como `rentalId`. "Sem aluguel" escolhido pelo
   * usuário vira `noRental` — sem ele o servidor ligaria pela data. Vazio por qualquer outro
   * motivo (sem sugestão, AMBIGUOUS intocado) não manda nada: o servidor decide pela data.
   */
  private rentalOnCreate(rentalId: string): Pick<CreateFineRequest, 'rentalId' | 'noRental'> {
    if (rentalId) return { rentalId };
    return this.rentalMode === 'user' ? { noRental: true } : {};
  }

  private onSaved(id: string): void {
    this.notifications.success('Multa salva.');
    this.router.navigate(['/multas', id]);
  }

  /**
   * Backend `fieldErrors` land inline under the matching control; only the leftover
   * goes to the form banner. Never a toast — `handleForm` claims the error.
   */
  private handleError(err: HttpErrorResponse): void {
    this.saving.set(false);
    const { formMessage } = this.apiErrors.handleForm(
      err,
      this.form,
      'Não foi possível salvar a multa.',
    );
    this.error.set(formMessage);
  }

  /** Converts backend LocalDateTime (yyyy-MM-ddTHH:mm:ss[.SSS]) to <input type="datetime-local"> value. */
  private isoToInputDateTime(iso: string): string {
    if (!iso) return '';
    // slice to minute precision
    return iso.length >= 16 ? iso.slice(0, 16) : iso;
  }

  /**
   * Edição: o campo mostra só até o minuto, mas a multa importada pode ter segundos
   * ("14:37:22"). Se o minuto que o usuário vê não mudou, devolve a data GRAVADA — senão o
   * servidor enxerga data nova e religa o aluguel (perdendo uma escolha feita no AMBIGUOUS).
   */
  private infractionDateToSave(value: string): string {
    const stored = this.saved()?.infractionDate;
    if (stored && this.isoToInputDateTime(stored) === value) return stored;
    return this.inputDateTimeToIso(value);
  }

  /** datetime-local returns yyyy-MM-ddTHH:mm → add ':00' for backend LocalDateTime. */
  private inputDateTimeToIso(v: string): string {
    if (!v) return '';
    return v.length === 16 ? `${v}:00` : v;
  }

  protected cancel(): void {
    if (this.isEdit()) {
      this.router.navigate(['/multas', this.editingId()]);
    } else {
      this.router.navigate(['/multas']);
    }
  }
}
