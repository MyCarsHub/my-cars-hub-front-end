import { ExpensePaidBy, EXPENSE_PAID_BY_DEFAULT, paidByOrDefault } from '../../types/expense-paid-by.types';
import { PaidByField } from '../../components/paid-by/paid-by-field';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EMPTY, type Observable, catchError, finalize, of, switchMap, tap } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { BackLink } from '../../components/core/back-link/back-link';
import { everyDriver, everyVehicle } from '../../components/lists/every-record';
import { FormLoading } from '../../components/core/form-board/form-loading';
import { FieldBox } from '../../components/form-field/field-box';
import { ownedErrors } from '../../services/http-errors.context';
import { RecordWrites, isAnswerLost } from '../../services/record-write';
import { routeIds } from '../../services/route-ids';
import { type SameSession, injectSameSession } from '../../services/still-here';
import { UiNext } from '../../services/ui-next.service';
import { formatPersonName, formatPlate } from '../../utils/display-format';
import { formatPhoneDisplay, phoneToSave } from '../../utils/phone-mask';
import { RentalVisit } from '../../services/rental-visit';
import { IncidentAttachments } from './form/incident-attachments';
import { IncidentFormBoard } from './form/incident-form-board';
import { INCIDENT_WRITES, incidentName } from './incident-words';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { BannerInView } from '../../components/alert-banner/banner-in-view';
import { LoadFailed } from '../../components/core/load-failed/load-failed';
import { MAX_DOCUMENT_LABEL } from '../../components/documents/document-file-rules';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import { ApiErrorService } from '../../services/api-error.service';
import { clearServerErrors } from '../../services/api-error';
import { NotificationService } from '../../services/notification.service';
import { VehicleIncidentsService } from '../../services/vehicle-incidents.service';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import { toCents } from '../../components/vehicles/insurance-form-fields/insurance-utils';
import type { Vehicle, VehicleListItem } from '../../types/vehicle.types';
import { DriverListItem } from '../../types/driver.types';
import {
  CreateVehicleIncidentRequest,
  INCIDENT_FAULT_PARTY_OPTIONS,
  INCIDENT_TYPE_OPTIONS,
  IncidentFaultParty,
  IncidentType,
  UpdateVehicleIncidentRequest,
  VehicleIncident,
} from '../../types/vehicle-incident.types';
import { VehicleLabelPipe } from '../../pipes/vehicle-label.pipe';
import { PlatePipe } from '../../pipes/plate.pipe';
import { PersonNamePipe } from '../../pipes/person-name.pipe';
import { injectSavedMoment } from '../../components/core/result-sheet/saved-moment';
import { LockedFields } from '../../components/form-field/locked-fields';
import { incidentLocks } from './form/incident-locks';
import { incidentSaved } from './incident-moment';

/**
 * Registro e correção de um sinistro.
 *
 * O que NÃO existe aqui, e não pode passar a existir: campo de status. Um
 * sinistro nasce OPEN / NOT_FILED e só se move pelos dois endpoints de
 * transição, que validam a máquina de estados — o backend recusa status no POST
 * e no PUT justamente para não haver esse atalho. Quem move estado é
 * `IncidentStatusCard`, na tela de detalhe.
 *
 * Também fora do modo edição: o veículo. Sinistro pertence ao carro em que
 * aconteceu; "mudar de veículo" é registro errado, que se apaga e refaz.
 *
 * DADO PESSOAL: os campos do terceiro envolvido são coletados aqui e só
 * aparecem no detalhe. Nunca os leve para uma tela de lista.
 */
@Component({
  selector: 'app-incident-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PersonNamePipe, PlatePipe, VehicleLabelPipe, ReactiveFormsModule, DefaultPageLayout, PageCard, AlertBanner, BannerInView, LoadFailed, FormField, FieldControl, PaidByField, BackLink, FieldBox, FormLoading, IncidentFormBoard, LockedFields, NgTemplateOutlet, RouterLink],
  templateUrl: './incident-form.html',
})
export class IncidentForm implements OnInit {
  private readonly incidentsService = inject(VehicleIncidentsService);
  private readonly vehiclesService = inject(VehiclesService);
  private readonly driverService = inject(DriverService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly next = inject(UiNext).on;
  /** Saiu da tela com o pedido no caminho: a resposta não leva a pessoa de volta. */
  private readonly visit = new RentalVisit();
  private readonly writes = new RecordWrites(this.visit);
  private readonly celebrate = injectSavedMoment();
  private readonly sameSession = injectSameSession();
  private readonly destroyRef = inject(DestroyRef);

  protected readonly typeOptions = INCIDENT_TYPE_OPTIONS;
  protected readonly faultPartyOptions = INCIDENT_FAULT_PARTY_OPTIONS;

  protected readonly editingId = signal<string | null>(null);
  /** O sinistro existe: ou a tela abriu como edição, ou o registro passou e faltou subir um anexo. */
  protected readonly isEdit = computed(() => this.editingId() !== null);
  /** A tela abriu como registro. */
  protected readonly creating = signal(true);
  /** Os arquivos do registro, só no visual novo. */
  protected readonly files = new IncidentAttachments();
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** O servidor não respondeu: a mensagem leva a pessoa a conferir antes de repetir. */
  protected readonly lost = signal(false);
  /** O sinistro como o servidor o devolveu, na edição. */
  private readonly stored = signal<VehicleIncident | null>(null);
  /** A leitura do registro falhou: o formulário não aparece (FIX-0983). */
  protected readonly loadError = signal<string | null>(null);

  /** A frota no registro; na edição, só o carro do sinistro. */
  protected readonly vehicles = signal<(Vehicle | VehicleListItem)[]>([]);
  protected readonly drivers = signal<DriverListItem[]>([]);

  /**
   * Teto do seletor de data/hora. O backend recusa sinistro no futuro
   * (`@PastOrPresent`); calculado aqui porque o template não tem `new Date()`.
   * Fixado na entrada da tela — não precisa acompanhar o relógio.
   */
  protected readonly maxOccurredAt = nowAsInputDateTime();

  protected readonly vehicleMessages: Readonly<Record<string, string>> = {
    required: 'Selecione o veículo do sinistro.',
  };
  protected readonly typeMessages: Readonly<Record<string, string>> = {
    required: 'Selecione o tipo do sinistro.',
  };
  protected readonly occurredAtMessages: Readonly<Record<string, string>> = {
    required: 'Informe quando o sinistro aconteceu.',
  };
  protected readonly descriptionMessages: Readonly<Record<string, string>> = {
    required: 'Descreva o que aconteceu.',
    maxlength: 'A descrição deve ter no máximo 1000 caracteres.',
  };

  protected readonly form = this.fb.nonNullable.group({
    vehicleId: ['', [Validators.required]],
    driverId: [''],
    incidentType: ['COLLISION' as IncidentType, [Validators.required]],
    occurredAt: ['', [Validators.required]],
    location: ['', [Validators.maxLength(200)]],
    description: ['', [Validators.required, Validators.maxLength(1000)]],
    atFaultParty: ['UNKNOWN' as IncidentFaultParty],
    estimatedCostReais: [null as number | null, [Validators.min(0)]],
    deductibleReais: [null as number | null, [Validators.min(0)]],
    thirdPartyName: ['', [Validators.maxLength(150)]],
    thirdPartyDocument: ['', [Validators.maxLength(30)]],
    thirdPartyPhone: ['', [Validators.maxLength(30)]],
    thirdPartyPlate: ['', [Validators.maxLength(10)]],
    notes: [''],
    paidBy: [EXPENSE_PAID_BY_DEFAULT as ExpensePaidBy],
    /** Opt-in explícito. O backend nunca mexe num veículo RENTED. */
    takeVehicleOutOfService: [false],
  });

  private readonly formEvents = toSignal(this.form.events, { initialValue: null });
  protected readonly driverName = computed(() => {
    this.formEvents();
    const id = this.form.controls.driverId.value;
    return formatPersonName(this.drivers().find((d) => d.id === id)?.name) || '';
  });
  protected readonly locks = incidentLocks(this.stored, this.driverName);

  ngOnInit(): void {
    everyDriver(this.driverService, { sort: 'name_asc' }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (res) => this.drivers.set(res.content ?? []),
      error: () => this.drivers.set([]),
    });

    this.visit.startsOver(
      this.vehicles, this.stored, this.files.waiting, this.loading, this.saving, this.error, this.lost, this.loadError,
    );
    routeIds(this.route).pipe(takeUntilDestroyed(this.destroyRef)).subscribe((id) => this.open(id));
  }

  /** O endereço pode ir de uma edição para outra sem recriar a tela: nada da primeira fica na segunda. */
  private open(id: string | null): void {
    this.visit.leave();
    this.editingId.set(id);
    this.creating.set(id === null);
    if (id) {
      this.form.reset();
      // Veículo é imutável depois do registro — o backend nem lê o campo no PUT.
      this.form.controls.vehicleId.disable();
      this.load(id);
      return;
    }
    everyVehicle(this.vehiclesService, { sort: 'plate_asc' }).pipe(this.visit.whileOpen()).subscribe({
      next: (res) => this.vehicles.set(res.content ?? []),
      error: () => this.vehicles.set([]),
    });
  }

  private loadVehicle(id: string): void {
    // A foto só entra no visual novo, que mostra o carro travado.
    const read = this.next() ? this.vehiclesService.getOne(id, { includePhoto: true }) : this.vehiclesService.getOne(id);
    read.pipe(this.visit.whileOpen()).subscribe({
      next: (vehicle) => this.vehicles.set([vehicle]),
      error: () => this.vehicles.set([]),
    });
  }

  protected load(id = this.editingId() ?? ''): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.incidentsService.getOne(id, this.next() ? ownedErrors() : undefined).pipe(this.visit.whileOpen()).subscribe({
      next: (incident) => {
        this.stored.set(incident);
        this.form.patchValue({
          vehicleId: incident.vehicleId,
          driverId: incident.driverId ?? '',
          incidentType: incident.incidentType,
          occurredAt: isoToInputDateTime(incident.occurredAt),
          location: incident.location ?? '',
          description: incident.description,
          atFaultParty: incident.atFaultParty,
          estimatedCostReais: centsToReaisInput(incident.estimatedCostCents),
          deductibleReais: centsToReaisInput(incident.deductibleCents),
          thirdPartyName: incident.thirdPartyName ?? '',
          thirdPartyDocument: incident.thirdPartyDocument ?? '',
          thirdPartyPhone: this.next() ? formatPhoneDisplay(incident.thirdPartyPhone) : (incident.thirdPartyPhone ?? ''),
          thirdPartyPlate: this.next() ? formatPlate(incident.thirdPartyPlate, { empty: '' }) : (incident.thirdPartyPlate ?? ''),
          notes: incident.notes ?? '',
          paidBy: paidByOrDefault(incident.paidBy),
        });
        this.loading.set(false);
        this.loadVehicle(incident.vehicleId);
      },
      error: (err: HttpErrorResponse) => {
        this.loadError.set(this.apiErrors.messageFor(err, 'Sinistro não encontrado.'));
        this.loading.set(false);
      },
    });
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

    const shared = {
      driverId: raw.driverId || null,
      incidentType: raw.incidentType,
      occurredAt: inputDateTimeToIso(raw.occurredAt),
      location: raw.location?.trim() || null,
      description: raw.description.trim(),
      atFaultParty: raw.atFaultParty,
      estimatedCostCents: toCents(raw.estimatedCostReais),
      deductibleCents: toCents(raw.deductibleReais),
      thirdPartyName: raw.thirdPartyName?.trim() || null,
      thirdPartyDocument: raw.thirdPartyDocument?.trim() || null,
      thirdPartyPhone: this.phone(raw.thirdPartyPhone.trim()) || null,
      thirdPartyPlate: this.plateOf(raw.thirdPartyPlate.trim().toUpperCase()) || null,
      notes: raw.notes?.trim() || null,
      paidBy: raw.paidBy,
      ...this.lockedValues(),
    };

    if (this.isEdit()) {
      const payload: UpdateVehicleIncidentRequest = shared;
      this.save(this.incidentsService.update(this.editingId()!, payload, ownedErrors()), raw.occurredAt).subscribe({
        next: (incident) => this.onSaved(incident.id, 'Sinistro atualizado.'),
        error: (err: HttpErrorResponse) => this.handleError(err),
      });
      return;
    }

    const payload: CreateVehicleIncidentRequest = {
      ...shared,
      vehicleId: raw.vehicleId,
      takeVehicleOutOfService: raw.takeVehicleOutOfService,
    };
    const watch = this.writes.watch();
    const same = this.sameSession();
    const created$ = this.incidentsService.create(payload, ownedErrors()).pipe(
      tap((incident) => {
        if (same()) this.onCreated(incident, raw.takeVehicleOutOfService, watch.left());
      }),
      finalize(() => watch.stop()),
    );
    this.save(created$, raw.occurredAt).subscribe({
      next: (incident) => this.onRegistered(incident, raw.takeVehicleOutOfService),
      error: (err: HttpErrorResponse) => this.handleError(err),
    });
  }

  /** The server fills the deductible from the policy: who does not write values sends what it stored. */
  private lockedValues(): Partial<Pick<VehicleIncident, 'estimatedCostCents' | 'deductibleCents' | 'paidBy'>> {
    const stored = this.stored();
    if (!stored || !this.locks.values()) return {};
    return { estimatedCostCents: stored.estimatedCostCents, deductibleCents: stored.deductibleCents, paidBy: stored.paidBy };
  }

  /** O telefone e a placa abrem escritos por extenso; quem não mexeu neles manda o que estava gravado. */
  private phone(shown: string): string {
    return this.next() ? phoneToSave(shown, this.stored()?.thirdPartyPhone, (typed) => typed) : shown;
  }

  private plateOf(shown: string): string {
    const plate = this.stored()?.thirdPartyPlate?.trim().toUpperCase();
    if (!this.next() || !plate) return shown;
    return shown === formatPlate(plate) ? plate : shown.replace('-', '');
  }

  /** Salva e depois sobe os arquivos. Sair da tela no meio não derruba nada: só a resposta deixa de agir nela. */
  private save(save$: Observable<VehicleIncident>, occurredAt: string): Observable<VehicleIncident> {
    const name = incidentName(occurredAt);
    const watch = this.writes.watch();
    const same = this.sameSession();
    return save$.pipe(
      switchMap((incident) => this.sendFiles(incident, name, watch.left, same)),
      finalize(() => watch.stop()),
      this.writes.answer(name, INCIDENT_WRITES.save),
    );
  }

  private onCreated(incident: VehicleIncident, asked: boolean, left: boolean): void {
    // O backend só para o veículo se ele estava AVAILABLE; quando o pedido
    // não pôde ser atendido o usuário precisa saber, ou vai supor que o
    // carro saiu de circulação e ele continua alugável.
    // No visual novo a folha "Sinistro registrado" diz isso, se ela for aparecer.
    const told = this.next() && !left && this.files.waiting().length === 0;
    if (asked && incident.vehicleTakenOutOfService === false && !told) {
      this.notifications.warning(
        `${left ? `${incidentName(incident.occurredAt)}: s` : 'S'}inistro registrado, mas o veículo NÃO foi parado: ele não estava disponível ` +
          '(alugado ou já em manutenção). Ajuste o status do veículo manualmente.',
      );
    }
    if (left || this.files.waiting().length === 0) return;
    this.stored.set(incident);
    this.nowEditing(incident.id);
  }

  /** O sinistro existe: salvar de novo atualiza ele, nunca registra outro. */
  private nowEditing(id: string): void {
    this.editingId.set(id);
    this.form.controls.vehicleId.disable();
  }

  /** Os anexos sobem depois de o sinistro existir. Se um falha, a tela fica, e salvar de novo manda só o que faltou. */
  private sendFiles(incident: VehicleIncident, name: string, left: () => boolean, same: SameSession): Observable<VehicleIncident> {
    return this.files.send((kind, file) => this.incidentsService.uploadDocument(incident.id, kind, file, ownedErrors()), same).pipe(
      switchMap(() => (same() ? of(incident) : EMPTY)),
      catchError((err: HttpErrorResponse) => {
        this.apiErrors.claim(err);
        if (!same()) return EMPTY;
        const check = left() ? 'Confira nos documentos dele.' : 'Confira antes de repetir.';
        const reason = err.status === 413 ? `O arquivo passou do limite de ${MAX_DOCUMENT_LABEL}.` : this.writes.failure(err, INCIDENT_WRITES.file, check);
        if (left()) {
          if (err.status !== 401) this.notifications.error(`${name} foi registrado, mas um arquivo pode não ter subido. ${reason}`);
          return EMPTY;
        }
        this.saving.set(false);
        const waiting = this.files.waiting().length;
        this.error.set(
          `O sinistro foi registrado. ${reason} ${waiting === 1 ? '1 arquivo continua' : `${waiting} arquivos continuam`} na lista: salve de novo para enviar só o que faltou.`,
        );
        return EMPTY;
      }),
    );
  }

  private onRegistered(incident: VehicleIncident, asked: boolean): void {
    const shown = this.celebrate(() => incidentSaved(incident, asked, this.vehicles().find((v) => v.id === incident.vehicleId) ?? null), {
      page: ['/sinistros', incident.id],
      list: ['/sinistros'],
      stayed: () => {
        this.nowEditing(incident.id);
        this.saving.set(false);
      },
    });
    if (!shown) this.onSaved(incident.id, 'Sinistro registrado.');
  }

  private onSaved(id: string, message: string): void {
    this.notifications.success(message);
    this.writes.open(['/sinistros', id], () => {
      this.nowEditing(id);
      this.saving.set(false);
    });
  }

  /**
   * `fieldErrors` do backend caem inline sob o controle correspondente; só o
   * que sobra vai para o banner do formulário. Nunca um toast — `handleForm`
   * reivindica o erro.
   */
  private handleError(err: HttpErrorResponse): void {
    this.saving.set(false);
    if (isAnswerLost(err)) {
      this.lost.set(true);
      this.error.set(this.writes.failure(err, INCIDENT_WRITES.save, 'Confira antes de salvar de novo.'));
      return;
    }
    const { formMessage } = this.apiErrors.handleForm(err, this.form, INCIDENT_WRITES.save.refused);
    this.error.set(formMessage);
  }

  protected cancel(): void {
    if (this.isEdit()) {
      this.router.navigate(['/sinistros', this.editingId()]);
    } else {
      this.router.navigate(['/sinistros']);
    }
  }
}

/** Backend `LocalDateTime` (yyyy-MM-ddTHH:mm:ss[.SSS]) → valor de `datetime-local`. */
function isoToInputDateTime(iso: string): string {
  if (!iso) return '';
  return iso.length >= 16 ? iso.slice(0, 16) : iso;
}

/** `datetime-local` devolve yyyy-MM-ddTHH:mm → o backend espera os segundos. */
function inputDateTimeToIso(value: string): string {
  if (!value) return '';
  return value.length === 16 ? `${value}:00` : value;
}

function centsToReaisInput(cents: number | null | undefined): number | null {
  return cents == null ? null : cents / 100;
}

/** Agora, no fuso LOCAL, no formato de `datetime-local` (evita o shift de `toISOString`). */
function nowAsInputDateTime(): string {
  const d = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}
