import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, from, map, mergeMap, of } from 'rxjs';

import { StatusChip } from '../core/status-chip/status-chip';
import { ApiErrorService } from '../../services/api-error.service';
import { OwnerAccessService } from '../../services/owner-access.service';
import { OwnersService } from '../../services/owners.service';
import { OwnerAccessState } from '../../types/owner-access.types';
import { Owner } from '../../types/owner.types';
import { OWNER_ACCESS_CHIP } from '../../utils/owner-access-view';
import { documentLabel } from '../../utils/owners-view';

/** Quantos estados de acesso são lidos ao mesmo tempo (não há leitura em lote no backend). */
const ACCESS_CONCURRENCY = 4;

/** A busca só aparece quando a lista deixa de caber de uma olhada. */
export const OWNER_PICKER_SEARCH_FROM = 6;

function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * Corpo do seletor do atalho "Convidar proprietário" (Convites e Membros): a lista dos
 * proprietários com o estado do acesso de cada um, no mesmo chip do cartão do detalhe. Sem
 * folha própria: quem usa coloca dentro de `app-bottom-sheet`, como o `app-driver-picker`.
 */
@Component({
  selector: 'app-owner-invite-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, StatusChip],
  host: { class: 'block' },
  template: `
    <div class="space-y-3" data-owner-picker>
      @if (loading()) {
        <div class="space-y-2" aria-busy="true" role="status" aria-label="Carregando proprietários">
          @for (i of [1, 2, 3]; track i) {
            <div
              class="h-14 rounded-xl bg-surface-sunken dark:bg-placeholder-fill animate-pulse"
            ></div>
          }
        </div>
      } @else if (error(); as message) {
        <div class="space-y-3 text-center" data-owner-picker-error>
          <p role="alert" class="text-sm text-rose-700 dark:text-rose-300">{{ message }}</p>
          <button
            type="button"
            (click)="load()"
            class="press min-h-11 w-full sm:w-auto px-5 rounded-xl text-sm font-semibold border border-edge
                   bg-surface text-fg-soft hover:bg-surface-muted focus:outline-none
                   focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
          >
            Tentar novamente
          </button>
        </div>
      } @else if (owners().length === 0) {
        <div class="flex flex-col items-center text-center gap-3 px-3 py-6" data-owner-picker-empty>
          <p class="text-base font-semibold text-fg">Nenhum proprietário cadastrado</p>
          <p class="max-w-sm text-sm text-fg-muted">
            Cadastre o dono do carro primeiro. Depois é só voltar aqui e convidar.
          </p>
          <a
            routerLink="/proprietarios/novo"
            data-owner-picker-create
            class="press min-h-11 w-full sm:w-auto px-5 rounded-xl text-sm font-semibold inline-flex items-center
                   justify-center gap-2 bg-primary-500 text-white hover:bg-primary-600 shadow-sm
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
          >
            Cadastrar proprietário
          </a>
        </div>
      } @else {
        @if (searchable()) {
          <div class="relative">
            <label for="owner-picker-search" class="sr-only">Buscar proprietário</label>
            <span
              class="absolute inset-y-0 left-3 flex items-center text-fg-faint"
              aria-hidden="true"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="M21 21l-4.35-4.35" />
              </svg>
            </span>
            <input
              id="owner-picker-search"
              type="search"
              inputmode="search"
              autocomplete="off"
              placeholder="Nome do proprietário…"
              data-owner-picker-search
              [value]="query()"
              (input)="onSearch($event)"
              class="w-full min-h-12 pl-9 pr-3 text-base border border-edge-field rounded-xl bg-surface
                     text-fg focus:outline-none focus:ring-2 focus:ring-primary-400"
            />
          </div>
        }
        @if (visible().length === 0) {
          <p
            class="rounded-xl border border-dashed border-edge-strong p-5 text-center text-sm font-semibold text-fg"
          >
            Nenhum proprietário encontrado com essa busca.
          </p>
        } @else {
          <ul class="flex flex-col gap-1" aria-label="Proprietários">
            @for (o of visible(); track o.id; let i = $index) {
              <li>
                <button
                  type="button"
                  data-owner-picker-option
                  [attr.data-owner-id]="o.id"
                  (click)="picked.emit(o.id)"
                  class="enter-up press press-soft w-full min-h-14 px-3 py-2 rounded-xl text-left flex items-center gap-3
                         hover:bg-surface-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                  [style.--stagger-i]="i"
                >
                  <span class="min-w-0 flex-1">
                    <span class="block text-base font-semibold text-fg truncate">{{
                      o.fullName
                    }}</span>
                    <span class="block text-sm text-fg-subtle truncate">{{ document(o) }}</span>
                  </span>
                  @if (chipFor(o.id); as chip) {
                    <app-status-chip [tone]="chip.tone" size="sm" data-owner-picker-state>{{
                      chip.label
                    }}</app-status-chip>
                  }
                </button>
              </li>
            }
          </ul>
        }
      }
    </div>
  `,
})
export class OwnerInvitePicker implements OnInit {
  private readonly ownersService = inject(OwnersService);
  private readonly access = inject(OwnerAccessService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  /** O id do proprietário escolhido. */
  readonly picked = output<string>();

  protected readonly owners = signal<Owner[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly query = signal('');
  /** Estado do acesso por proprietário; ausente enquanto não chegou ou se a leitura falhou. */
  private readonly states = signal<Readonly<Record<string, OwnerAccessState>>>({});

  protected readonly searchable = computed(() => this.owners().length >= OWNER_PICKER_SEARCH_FROM);
  protected readonly visible = computed(() => {
    const q = fold(this.query().trim());
    return q ? this.owners().filter((o) => fold(o.fullName).includes(q)) : this.owners();
  });
  protected readonly document = documentLabel;

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.ownersService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.owners.set([...list].sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR')));
          this.loading.set(false);
          this.loadStates(list);
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.loading.set(false);
          this.error.set(
            this.apiErrors.messageFor(err, 'Não foi possível carregar os proprietários.'),
          );
        },
      });
  }

  protected chipFor(id: string): (typeof OWNER_ACCESS_CHIP)[OwnerAccessState] | null {
    const state = this.states()[id];
    return state ? OWNER_ACCESS_CHIP[state] : null;
  }

  protected onSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  /** Um a um (com limite): um estado que falha só deixa aquela linha sem chip. */
  private loadStates(list: readonly Owner[]): void {
    from(list)
      .pipe(
        mergeMap(
          (o) =>
            this.access.status(o.id).pipe(
              map((s) => ({ id: o.id, state: s.state })),
              catchError((err: unknown) => {
                this.apiErrors.claim(err);
                return of(null);
              }),
            ),
          ACCESS_CONCURRENCY,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((r) => {
        if (r) this.states.update((m) => ({ ...m, [r.id]: r.state }));
      });
  }
}
