import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { PageCard } from '../../../components/core/page-card/page-card';
import { UiNext } from '../../../services/ui-next.service';
import { QuickActionCard, QuickActionFace } from './quick-action-card';

interface QuickAction {
    readonly route: string;
    readonly label: string;
    readonly description: string;
    readonly icon: string;
    readonly face: QuickActionFace;
}

/** "Ações rápidas": the four registrations of the fleet, one tap each. New look: painted cards. */
@Component({
    selector: 'app-dashboard-quick-actions',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [PageCard, QuickActionCard],
    host: { class: 'contents' },
    template: `
        @if (next()) {
            <section class="min-w-0" aria-labelledby="dash-actions-title">
                <h2 id="dash-actions-title" class="mb-3 text-xl/7 tracking-tight text-fg">Ações rápidas</h2>
                <div class="grid grid-cols-2 gap-3 lg:grid-cols-4" data-quick-actions>
                    @for (a of actions; track a.route) {
                        <app-quick-action-card [route]="a.route" [label]="a.label" [description]="a.description" [icon]="a.icon" [face]="a.face" />
                    }
                </div>
            </section>
        } @else {
            <section class="mb-4 min-w-0">
                <app-page-card title="Ações rápidas">
                    <p class="px-4 sm:px-6 -mt-3 pb-3 text-xs text-fg-muted">Cadastre em um toque</p>
                    <div class="px-4 pb-4 sm:px-6 min-w-0 grid gap-3 grid-cols-2 xl:grid-cols-4" data-quick-actions>
                        @for (a of actions; track a.route) {
                            <app-quick-action-card [route]="a.route" [label]="a.label" [description]="a.description" [icon]="a.icon" />
                        }
                    </div>
                </app-page-card>
            </section>
        }
    `,
})
export class DashboardQuickActions {
    protected readonly next = inject(UiNext).on;
    protected readonly actions: readonly QuickAction[] = [
        {
            route: '/alugueis/novo',
            label: 'Novo aluguel',
            description: 'Reservar veículo',
            icon: 'M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4',
            face: { icon: 'key', paint: 'orange' },
        },
        {
            route: '/veiculos/novo',
            label: 'Novo veículo',
            description: 'Cadastrar frota',
            icon: 'M14 16H9m10 0h3v-3.15a1 1 0 0 0-.84-.99L16 11l-2.7-3.6a1 1 0 0 0-.8-.4H5.24a2 2 0 0 0-1.8 1.1l-.8 1.63A6 6 0 0 0 2 12.42V16h2 M7 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M17 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
            face: { icon: 'car', paint: 'blue' },
        },
        {
            route: '/manutencoes/novo',
            label: 'Nova manutenção',
            description: 'Agendar serviço',
            icon: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z',
            face: { icon: 'wrench', paint: 'white' },
        },
        {
            route: '/multas/novo',
            label: 'Registrar multa',
            description: 'Nova infração',
            icon: 'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z M12 9v4 M12 17h.01',
            face: { icon: 'alert', paint: 'plain' },
        },
    ];
}
