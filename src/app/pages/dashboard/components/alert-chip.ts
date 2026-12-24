import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { UiNext } from '../../../services/ui-next.service';

export type AlertVariant = 'rose' | 'danger' | 'warning' | 'info';

interface Palette {
    bg: string;
    text: string;
    border: string;
    iconBg: string;
    iconText: string;
}

const PALETTES: Record<AlertVariant, Palette> = {
    // O mais urgente da faixa (dinheiro vencido): rose, mais forte que o `danger` das multas.
    rose: {
        bg: 'bg-rose-50 dark:bg-rose-500/10',
        text: 'text-rose-800 dark:text-rose-200',
        border: 'border-rose-200 dark:border-rose-500/30',
        iconBg: 'bg-rose-100 dark:bg-rose-500/15',
        iconText: 'text-rose-600 dark:text-rose-300',
    },
    danger: {
        bg: 'bg-red-50 dark:bg-red-500/10',
        text: 'text-red-800 dark:text-red-200',
        border: 'border-red-100 dark:border-red-500/20',
        iconBg: 'bg-red-100 dark:bg-red-500/15',
        iconText: 'text-red-600 dark:text-red-300',
    },
    warning: {
        bg: 'bg-amber-50 dark:bg-amber-500/10',
        text: 'text-amber-800 dark:text-amber-200',
        border: 'border-amber-100 dark:border-amber-500/20',
        iconBg: 'bg-amber-100 dark:bg-amber-500/15',
        iconText: 'text-amber-600 dark:text-amber-300',
    },
    info: {
        bg: 'bg-blue-50 dark:bg-blue-500/10',
        text: 'text-blue-800 dark:text-blue-200',
        border: 'border-blue-100 dark:border-blue-500/20',
        iconBg: 'bg-blue-100 dark:bg-blue-500/15',
        iconText: 'text-blue-600 dark:text-blue-300',
    },
};

/** New look: an outlined pill on one line, and only the number has colour. */
const NEXT_CHIP =
    'press inline-flex items-center gap-2 min-h-11.5 px-4 rounded-full border-[1.5px] border-surface-strong ' +
    'text-sm text-fg whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500';
const NEXT_NUMBERS: Record<AlertVariant, string> = {
    rose: 'text-rose-700 dark:text-rose-300',
    danger: 'text-rose-700 dark:text-rose-300',
    warning: 'text-amber-700 dark:text-amber-300',
    info: 'text-brand-blue-strong dark:text-brand-blue',
};

@Component({
    selector: 'app-alert-chip',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: 'min-w-0 max-w-full' },
    template: `
        @if (next()) {
        <button type="button" [class]="nextChip" (click)="chipClick.emit()">
            @if (count() !== null) {
            <b class="font-bold tabular-nums" [class]="nextNumber()">{{ count() }}</b>
            }
            <span>{{ nextLabel() }}</span>
        </button>
        } @else {
        <button
            type="button"
            class="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-2xl border max-w-full
                   text-sm text-left transition-colors hover:brightness-95 focus:outline-none
                   focus:ring-2 focus:ring-primary-400"
            [class]="chipClasses()"
            (click)="chipClick.emit()"
        >
            <b class="font-semibold tabular-nums shrink-0" [class]="numberClasses()">{{ count() }}</b>
            <span class="text-fg-body min-w-0 break-words">{{ label() }}</span>
            @if (amountLabel(); as a) {
                <span class="text-xs text-fg-muted shrink-0">{{ a }}</span>
            }
        </button>
        }
    `,
})
export class AlertChip {
    protected readonly next = inject(UiNext).on;
    protected readonly nextChip = NEXT_CHIP;
    protected readonly nextNumber = computed(() => NEXT_NUMBERS[this.variant()]);
    protected readonly nextLabel = computed(() => {
        const label = (this.count() === 1 ? this.one() : null) ?? this.label();
        const amount = this.amountLabel();
        return amount ? `${label}, ${amount}` : label;
    });
    readonly variant = input<AlertVariant>('info');
    readonly label = input.required<string>();
    /** `null`: um aviso sem quantidade ("Busca de multas desligada"), só no visual novo. */
    readonly count = input<number | null>(null);
    /** New look: the label when the count is one ("seguro a vencer"). */
    readonly one = input<string | null>(null);
    /** Extra detail, only for chips the canvas does not have (fines, failed charges); the canvas chips are count + label. */
    readonly amountLabel = input<string | null>(null);
    /** Kept for call-site compatibility; the prototype chip is text only (coloured number + label). */
    readonly icon = input<string | null>(null);

    readonly chipClick = output<void>();

    protected readonly palette = computed(() => PALETTES[this.variant()]);
    protected readonly chipClasses = computed(() => {
        const p = this.palette();
        return `${p.bg} ${p.border}`;
    });
    protected readonly numberClasses = computed(() => this.palette().iconText);
}
