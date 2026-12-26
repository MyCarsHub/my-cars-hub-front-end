import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { distinctUntilChanged, map, skip, startWith } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { defaultPointsForSeverity } from '../../utils/status-maps';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { BannerInView } from '../../components/alert-banner/banner-in-view';
import { BackLink } from '../../components/core/back-link/back-link';
import { everyDriver, everyVehicle } from '../../components/lists/every-record';
import { Icon } from '../../components/core/icon/icon';
import { FormLoading } from '../../components/core/form-board/form-loading';
import { FieldBox } from '../../components/form-field/field-box';
import { SegmentedToggle } from '../../components/segmented-toggle/segmented-toggle';
import { ownedErrors } from '../../services/http-errors.context';
import { UiNext } from '../../services/ui-next.service';
import { RentalVisit } from '../../services/rental-visit';
import { FineFormBoard } from './form/fine-form-board';
import { fineLocks } from './form/fine-locks';
import { LockedFields } from '../../components/form-field/locked-fields';
import { LoadFailed } from '../../components/core/load-failed/load-failed';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import { FormDate } from '../../components/form-field/form-date';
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
import { DriverListItem } from '../../types/driver.types';
import { SearchSelect, SearchSelectOption } from '../../components/search-select/search-select';
import { formatPersonName, formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { initialsOf } from '../../utils/adjustments-view';
import { FineRentalField, FineRentalMode } from './fine-rental-field';
import { FineLookupInvite } from './lookup/fine-lookup-invite';
import { FineOriginCard } from './fine-origin-card';
import { RecordWrites, isAnswerLost } from '../../services/record-write';
import { fineLoadFallback, fineName } from './fine-write';
import { injectSavedMoment } from '../../components/core/result-sheet/saved-moment';
import { fineSaved } from './fine-moment';

const SAVE_WORDS = { maybe: 'A multa pode ter sido salva.', refused: 'Não foi possível salvar a multa.' };

const SEVERITY_VALUES: FineSeverity[] = ['LEVE', 'MEDIA', 'GRAVE', 'GRAVISSIMA'];
const STATUS_VALUES: FineStatus[] = ['PENDING', 'PAID', 'CONTESTED', 'CANCELED'];
const STATUS_CHOICES = FINE_STATUS_OPTIONS.filter((o) => o.value !== '').map((o) => ({
  value: o.value as FineStatus,
  label: o.label,
}));

@Component({
  selector: 'app-fine-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ReactiveFormsModule, DefaultPageLayout, PageCard, AlertBanner, BannerInView, LoadFailed, FormField, FieldControl, FormDate, SearchSelect, FineRentalField, FineOriginCard, BackLink, FieldBox, FineFormBoard, FormLoading, Icon, NgTemplateOutlet, SegmentedToggle, FineLookupInvite, LockedFields],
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
  private readonly destroyRef = inject(DestroyRef);
  protected readonly next = inject(UiNext).on;

  protected readonly severityOptions = FINE_SEVERITY_OPTIONS.filter((o) => o.value !== '');
  protected readonly statusChoices = computed(() => {
    const allowed = this.locks.statuses();
    return STATUS_CHOICES.filter((o) => !allowed || allowed.includes(o.value));
  });

  protected readonly editingId = signal<string | null>(null);
  protected readonly isEdit = computed(() => this.editingId() !== null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** O servidor não respondeu: a multa pode ter sido salva, e o aviso leva a conferir. */
  protected readonly lost = signal(false);
  /** A leitura do registro falhou: o formulário não aparece (FIX-0983). */
  protected readonly loadError = signal<string | null>(null);

  protected readonly vehicles = signal<VehicleListItem[]>([]);
  protected readonly drivers = signal<DriverListItem[]>([]);

  /** Lista com busca do Veículo (mesmo padrão do cadastro de aluguel): placa e modelo. */
  protected readonly vehicleOptions = computed<SearchSelectOption[]>(() =>
    this.vehicles().map((v) => ({
      id: v.id,
      title: formatPlate(v.plate),
      subtitle: formatVehicleLabel(v.brand, v.model),
    })),
  );
  protected readonly plate = computed(() => {
    const id = this.vehicleIdValue() || this.saved()?.vehicleId;
    return this.vehicleOptions().find((v) => v.id === id)?.title ?? '';
  });
  protected readonly driverText = computed(() => {
    const id = this.driverValue();
    return id ? (this.driverOptions().find((d) => d.id === id)?.title ?? '') : '';
  });
  protected readonly description = computed(() => {
    if (!this.next()) return 'Cadastre uma multa que chegou pelo correio ou pelo app do órgão.';
    if (!this.isEdit()) return 'Chegou pelo correio ou pelo app do órgão';
    return [this.saved()?.description, this.plate()].filter(Boolean).join(', ');
  });
  /** Motorista: opcional; "Não informado" é a escolha vazia. */
  protected readonly driverOptions = computed<SearchSelectOption[]>(() => [
    { id: '', title: 'Não informado' },
    ...this.drivers().map((d) => ({
      id: d.id,
      title: formatPersonName(d.name),
      initials: this.next() ? undefined : initialsOf(formatPersonName(d.name)),
    })),
  ]);
  /** Edição: o carro não muda; aparece só como texto. */
  protected readonly vehicleText = computed(() => {
    const id = this.vehicleIdValue() || this.saved()?.vehicleId;
    const v = this.vehicles().find((x) => x.id === id);
    if (!v) return '—';
    // Visual novo: sem a marca, placa e modelo cabem numa linha no celular.
    if (this.next()) return [formatPlate(v.plate), formatVehicleLabel('', v.model)].filter(Boolean).join(', ');
    return `${formatPlate(v.plate)} · ${formatVehicleLabel(v.brand, v.model)}`;
  });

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
  protected readonly driverValue = toSignal(this.form.controls.driverId.valueChanges, {
    initialValue: '',
  });
  protected readonly statusValue = toSignal(this.form.controls.status.valueChanges, {
    initialValue: this.form.controls.status.value,
  });
  /** O que esta pessoa só lê na edição: dinheiro que sai, e de quem é a multa. */
  protected readonly locks = fineLocks(this.saved, this.driverText);
  private readonly suggestion = signal<FineRentalSuggestion | null>(null);
  /** De onde veio o motorista: a dica fica enquanto ele é o da sugestão. */
  protected readonly driverHint = computed(() => {
    const sug = this.suggestion();
    const driver = this.driverValue();
    if (this.next()) {
      const fromRental = driver && (driver === sug?.driverId || driver === this.savedRental()?.driverId);
      return fromRental ? 'Vem do aluguel. Pode trocar.' : '';
    }
    return sug?.driverId && driver === sug.driverId
      ? 'Vem do aluguel. Quem paga você decide depois, na multa.'
      : 'Quem paga você decide depois, na multa.';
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
    if (rental?.driverId && !this.locks.driver()) {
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
    everyVehicle(this.vehiclesService, { sort: 'plate_asc' }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (res) => this.vehicles.set(res.content ?? []),
      error: () => this.vehicles.set([]),
    });
    everyDriver(this.driverService, { sort: 'name_asc' }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (res) => this.drivers.set(res.content ?? []),
      error: () => this.drivers.set([]),
    });

    const id = this.route.snapshot.paramMap.get('id');
    this.route.paramMap
      ?.pipe(
        map((params) => params.get('id')),
        startWith(id),
        distinctUntilChanged(),
        skip(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((other) => {
        this.visit.leave();
        this.form.reset();
        this.rentalMode = 'server';
        this.autoDriverId = null;
        if (other) this.edit(other);
      });
    if (id) {
      this.edit(id);
      return;
    }
    // Aberta pela página do carro (`?vehicleId=`): o carro já vem escolhido.
    const fromCar = this.route.snapshot.queryParamMap?.get('vehicleId');
    if (fromCar) this.form.controls.vehicleId.setValue(fromCar);
  }

  /** Outra multa no mesmo endereço, ou a página que ficou para trás: a resposta velha não age. */
  private readonly visit = new RentalVisit();
  private readonly writes = new RecordWrites(this.visit);
  private readonly celebrate = injectSavedMoment();

  constructor() {
    this.visit.startsOver(this.saved, this.loading, this.saving, this.error, this.lost, this.loadError, this.suggestion);
  }

  private edit(id: string): void {
    this.editingId.set(id);
    this.load(id);
    this.form.controls.vehicleId.disable();
  }

  protected load(id = this.editingId() ?? ''): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.finesService.getOne(id, this.next() ? ownedErrors() : undefined).pipe(this.visit.whileOpen()).subscribe({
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
        });
        this.lastSeverity = f.severity;
        this.loading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.loadError.set(this.apiErrors.messageFor(err, fineLoadFallback(err)));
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
   * Redesenho (MultRedForm): "Gravidade e pontos" é um campo só. Trocar a gravidade só troca
   * os pontos quando eles estão vazios ou ainda são os do CTB da gravidade anterior (o valor
   * automático): pontos gravados à mão ou vindos da busca ficam. Quem aceita a gravidade
   * padrão nunca dispara `(change)`: o `submit` completa pelo `pointsToSave` (FIX-0437).
   */
  protected onSeverityChange(): void {
    const severity = this.form.controls.severity.value;
    const points = this.form.controls.points.value;
    const previousAuto = defaultPointsForSeverity(this.lastSeverity);
    this.lastSeverity = severity;
    if (points != null && points !== previousAuto) return;
    this.form.controls.points.setValue(defaultPointsForSeverity(severity));
  }

  /** A gravidade antes do último `(change)`: os pontos dela são o valor automático. */
  private lastSeverity: FineSeverity = 'MEDIA';

  protected setVehicle(id: string): void {
    this.form.controls.vehicleId.setValue(id);
    this.form.controls.vehicleId.markAsDirty();
  }

  protected setDriver(id: string): void {
    this.form.controls.driverId.setValue(id);
    this.form.controls.driverId.markAsDirty();
  }

  protected vehicleError(): string | null {
    const c = this.form.controls.vehicleId;
    return c.touched && c.invalid ? this.vehicleMessages['required'] : null;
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
    this.lost.set(false);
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
        ...this.rentalChange(raw.rentalId),
      };
      this.finesService.update(this.editingId()!, payload).pipe(this.writes.answer(fineName(payload), SAVE_WORDS)).subscribe({
        next: (f) => this.onSaved(f, false),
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
        ...this.rentalOnCreate(raw.rentalId),
      };
      this.finesService.create(payload).pipe(this.writes.answer(fineName(payload), SAVE_WORDS)).subscribe({
        next: (f) => this.onSaved(f, true),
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

  private onSaved(fine: Fine, created: boolean): void {
    // A multa existe: salvar de novo atualiza ela, nunca cadastra outra.
    const stayed = () => {
      this.saved.set(fine);
      this.editingId.set(fine.id);
      this.form.controls.vehicleId.disable();
      this.saving.set(false);
    };
    if (created && this.celebrate(() => fineSaved(fine, this.vehicles().find((v) => v.id === fine.vehicleId) ?? null), { page: ['/multas', fine.id], list: ['/multas'], stayed })) return;
    this.notifications.success('Multa salva.');
    this.writes.open(['/multas', fine.id], stayed);
  }

  /**
   * Backend `fieldErrors` land inline under the matching control; only the leftover
   * goes to the form banner. Never a toast — `handleForm` claims the error.
   */
  private handleError(err: HttpErrorResponse): void {
    this.saving.set(false);
    if (isAnswerLost(err)) {
      this.lost.set(true);
      this.error.set(this.writes.failure(err, SAVE_WORDS, 'Confira antes de salvar de novo.'));
      return;
    }
    const { formMessage } = this.apiErrors.handleForm(err, this.form, SAVE_WORDS.refused);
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
