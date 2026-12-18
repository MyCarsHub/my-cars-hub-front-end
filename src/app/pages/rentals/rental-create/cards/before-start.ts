import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Params, RouterLink } from '@angular/router';

import { StatusChip } from '../../../../components/core/status-chip/status-chip';
import {
  CompanyContactGate,
  ContactReadiness,
} from '../../../../services/company-contact-gate.service';
import { OPEN_BLOCK_PARAM } from '../../../../types/fleet-finance.types';
import { RETURN_PARAM, safeReturnUrl } from '../../rental-readiness';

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
  readonly link: { readonly commands: string[]; readonly queryParams: Params } | null;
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
 * uses (`CompanyContactGate.ensureComplete`), on this screen; the CNH goes to the driver form
 * opened on the CNH block, which comes back here after saving (the draft keeps the rental).
 * The authoritative locks stay on the backend (readiness, preflight and create).
 */
@Component({
  selector: 'app-rc-before-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, StatusChip],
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
              } @else if (r.link; as l) {
                <a class="bs-go" [routerLink]="l.commands" [queryParams]="l.queryParams"
                  [attr.aria-label]="'Resolver: ' + r.title"
                  [attr.data-testid]="'before-start-resolve-' + r.key">Resolver</a>
              } @else {
                <button type="button" class="bs-go" (click)="resolveContact()" [disabled]="resolving()"
                  [attr.aria-label]="'Resolver: ' + r.title"
                  [attr.data-testid]="'before-start-resolve-' + r.key">Resolver</button>
              }
            </li>
          }
        </ul>
      </section>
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
    :host-context(.dark) .bs-go { color: var(--color-primary-400); }
  `,
})
export class RcBeforeStart implements OnInit {
  private readonly gate = inject(CompanyContactGate);
  private readonly destroyRef = inject(DestroyRef);

  /** The picked driver; `null` before one is picked (no CNH row then). */
  readonly driver = input<BeforeStartDriver | null>(null);
  /** Where the driver form comes back to after saving the CNH (only `/alugueis/novo…`). */
  readonly returnUrl = input<string>('/alugueis/novo');

  private readonly contact = signal<ContactReadiness | null>(null);
  private readonly contactDone = signal(false);
  protected readonly resolving = signal(false);

  private readonly cnhRow = computed<BeforeStartRow | null>(() => {
    const d = this.driver();
    if (!d) return null;
    const parts = missingLicenseParts(d);
    if (parts.length === 0) return null;
    const back = safeReturnUrl(this.returnUrl());
    return {
      key: 'cnh',
      title: 'CNH do motorista',
      text: `${d.name.trim() || 'O motorista'} ainda não tem ${joinPt(parts)}`,
      done: false,
      link: {
        commands: ['/motoristas', d.id, 'editar'],
        queryParams: { [OPEN_BLOCK_PARAM]: 'cnh', ...(back ? { [RETURN_PARAM]: back } : {}) },
      },
    };
  });

  private readonly contactRow = computed<BeforeStartRow | null>(() => {
    if (this.contactDone()) {
      return { key: 'contact', title: 'Dados da locadora', text: 'Salvos. O contrato já pode sair.', done: true, link: null };
    }
    const r = this.contact();
    if (!r || r.complete) return null;
    const labels = r.missing.map((m) => m.label.trim()).filter((l) => l !== '');
    return {
      key: 'contact',
      title: 'Dados da locadora',
      text: labels.length ? `O contrato precisa de ${joinPt(labels)}` : 'O contrato precisa dos dados de contato da locadora',
      done: false,
      link: null,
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

  protected resolveContact(): void {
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
