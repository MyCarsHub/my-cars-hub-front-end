import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { StatusChip } from '../../../../components/core/status-chip/status-chip';
import {
  CompanyContactGate,
  ContactReadiness,
} from '../../../../services/company-contact-gate.service';
import { DriverResponse } from '../../../../types/driver.types';
import { RcCnhSheet } from './cnh-sheet';

/** What the card needs of the picked driver (a `DriverListItem` fits). */
export interface BeforeStartDriver {
  readonly id: string;
  readonly name: string;
  readonly licenseNumber: string | null;
  readonly licenseCategory: string | null;
  readonly licenseExpiry: string | null;
}

interface BeforeStartRow {
  readonly key: 'cnh' | 'contact';
  readonly title: string;
  readonly text: string;
  readonly done: boolean;
}

/** "a", "a e b", "a, b e c". */
export function joinPt(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`;
}

/** The CNH parts the driver still lacks, in the form's order; empty = nothing missing. */
export function missingLicenseParts(d: BeforeStartDriver): string[] {
  const blank = (v: string | null) => (v ?? '').trim() === '';
  return [
    blank(d.licenseNumber) ? 'número' : '',
    blank(d.licenseCategory) ? 'categoria' : '',
    blank(d.licenseExpiry) ? 'validade' : '',
  ].filter((p) => p !== '');
}

/**
 * "Antes de começar, falta" (prancha OnbPreflight, 15/12): on top of the Novo aluguel, what the
 * rental will need and is not there yet, before the person fills the cards. The driver's CNH
 * (from the picked driver) and the company contact the contract needs
 * (`GET /companies/me/contact-readiness`). With nothing missing the card is not drawn.
 *
 * "Resolver": the company contact opens the same notice with the quick form the create already
 * uses (`CompanyContactGate.ensureComplete`), on this screen; the CNH opens the CNH sheet
 * (`RcCnhSheet`), also on this screen. Either way the row turns "Feito" and the rental stays.
 * The authoritative locks stay on the backend (readiness, preflight and create).
 */
@Component({
  selector: 'app-rc-before-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatusChip, RcCnhSheet],
  host: { class: 'block', '[class.hidden]': 'rows().length === 0' },
  template: `
    @if (rows().length > 0) {
      <section class="rc-card" aria-labelledby="rc-before-start" data-testid="before-start">
        <div class="rc-ch bs-head">
          <h2 class="bs-title" id="rc-before-start">Antes de começar, falta</h2>
          <p class="bs-sub">Resolva aqui, sem sair do aluguel.</p>
        </div>
        <ul class="rc-cb bs-list">
          @for (r of rows(); track r.key) {
            <li class="bs-row" [attr.data-testid]="'before-start-' + r.key">
              <span class="bs-tx">
                <b>{{ r.title }}</b>
                <span>{{ r.text }}</span>
              </span>
              @if (r.done) {
                <app-status-chip tone="green">Feito</app-status-chip>
              } @else {
                <button type="button" class="bs-go" (click)="resolve(r.key)" [disabled]="resolving()"
                  [attr.aria-label]="'Resolver: ' + r.title"
                  [attr.data-testid]="'before-start-resolve-' + r.key">Resolver</button>
              }
            </li>
          }
        </ul>
      </section>
    }
    @if (cnhSheet(); as d) {
      <app-rc-cnh-sheet [driverId]="d.id" [name]="d.name" (saved)="onCnhSaved($event)" (closed)="cnhSheet.set(null)" />
    }
  `,
  styles: `
    .bs-head { display: flex; flex-direction: column; gap: 2px; }
    .bs-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; color: var(--color-fg-body); }
    .bs-sub { margin: 0; font-size: 14px; line-height: 20px; font-weight: 400; color: var(--color-fg-subtle); }
    .bs-list { list-style: none; margin: 0; }
    .bs-row {
      display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 12px 14px;
      border-radius: 12px; background: var(--color-canvas);
    }
    .bs-tx { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .bs-tx b { font-size: 15px; line-height: 22px; font-weight: 600; color: var(--color-fg); }
    .bs-tx span { font-size: 14px; line-height: 20px; color: var(--color-fg-subtle); }
    .bs-go {
      display: inline-flex; align-items: center; justify-content: center; min-height: 44px; min-width: 44px;
      padding: 0 8px; border: 0; background: transparent; font: inherit; font-size: 15px; font-weight: 600;
      color: var(--color-primary-700); text-decoration: none; cursor: pointer; border-radius: 8px;
    }
    .bs-go:disabled { opacity: 0.6; cursor: progress; }
    .bs-go:focus-visible { outline: 2px solid var(--color-primary-400); outline-offset: 2px; }
    :host-context(.ui-next) .bs-title { font-size: var(--text-xl); line-height: 28px; font-weight: 400; letter-spacing: -0.02em; color: var(--color-fg); }
    :host-context(.ui-next) :is(.bs-sub, .bs-tx span) { color: var(--color-fg-muted); }
    :host-context(.ui-next) .bs-row { padding: 0; background: none; }
    :host-context(.ui-next) .bs-tx b { font-size: var(--text-base); font-weight: 400; }
    :host-context(.ui-next) .bs-go { font-size: var(--text-base); font-weight: 400; }
    :host-context(.dark) .bs-go { color: var(--color-primary-400); }
  `,
})
export class RcBeforeStart implements OnInit {
  private readonly gate = inject(CompanyContactGate);
  private readonly destroyRef = inject(DestroyRef);

  /** The picked driver; `null` before one is picked (no CNH row then). */
  readonly driver = input<BeforeStartDriver | null>(null);
  /** The CNH was saved in the sheet: the page refreshes its driver and asks readiness again. */
  readonly cnhSaved = output<DriverResponse>();

  private readonly contact = signal<ContactReadiness | null>(null);
  private readonly contactDone = signal(false);
  protected readonly resolving = signal(false);
  /** The driver whose CNH sheet is open. */
  protected readonly cnhSheet = signal<BeforeStartDriver | null>(null);
  /** The driver whose CNH was saved here: the row stays as "Feito" for them. */
  private readonly cnhDoneFor = signal<string | null>(null);

  private readonly cnhRow = computed<BeforeStartRow | null>(() => {
    const d = this.driver();
    if (!d) return null;
    if (this.cnhDoneFor() === d.id) {
      return { key: 'cnh', title: 'CNH do motorista', text: 'Salva no cadastro do motorista.', done: true };
    }
    const parts = missingLicenseParts(d);
    if (parts.length === 0) return null;
    return {
      key: 'cnh',
      title: 'CNH do motorista',
      text: `${d.name.trim() || 'O motorista'} ainda não tem ${joinPt(parts)}`,
      done: false,
    };
  });

  private readonly contactRow = computed<BeforeStartRow | null>(() => {
    if (this.contactDone()) {
      return { key: 'contact', title: 'Dados da locadora', text: 'Salvos. O contrato já pode sair.', done: true };
    }
    const r = this.contact();
    if (!r || r.complete) return null;
    const labels = r.missing.map((m) => m.label.trim()).filter((l) => l !== '');
    return {
      key: 'contact',
      title: 'Dados da locadora',
      text: labels.length ? `O contrato precisa de ${joinPt(labels)}` : 'O contrato precisa dos dados de contato da locadora',
      done: false,
    };
  });

  protected readonly rows = computed(() =>
    [this.cnhRow(), this.contactRow()].filter((r): r is BeforeStartRow => r !== null),
  );

  ngOnInit(): void {
    // Fails open (complete: true) on a network error: the create still refuses on the server.
    this.gate
      .readiness()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((r) => this.contact.set(r));
  }

  protected resolve(key: BeforeStartRow['key']): void {
    if (key === 'cnh') this.cnhSheet.set(this.driver());
    else this.resolveContact();
  }

  protected onCnhSaved(d: DriverResponse): void {
    this.cnhDoneFor.set(d.id);
    this.cnhSaved.emit(d);
  }

  private resolveContact(): void {
    if (this.resolving()) return;
    this.resolving.set(true);
    this.gate
      .ensureComplete()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((ok) => {
        this.resolving.set(false);
        if (ok) this.contactDone.set(true);
      });
  }
}
