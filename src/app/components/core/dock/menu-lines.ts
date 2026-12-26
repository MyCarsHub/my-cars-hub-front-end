import { HttpClient, HttpHandler } from '@angular/common/http';
import { Injectable, Injector, inject } from '@angular/core';
import { EMPTY, Observable, catchError, map, merge, of, timeout } from 'rxjs';

import { AdminChargesService } from '../../../pages/admin/charges/admin-charges.service';
import { addDays, brl, daysBetween, ddmm } from '../../../pages/driver-finance/driver-finance.calc';
import { HttpDriverFinanceSource } from '../../../pages/driver-finance/driver-finance.source';
import type { DriverDashboardData } from '../../../pages/driver-finance/driver-finance.types';
import { kmText } from '../../../pages/driver-owner/car/own-car.model';
import { DriverProfileService } from '../../../services/driver-profile.service';
import { FinesService } from '../../../services/fines.service';
import { OWNED_HTTP_ERRORS } from '../../../services/http-errors.context';
import { InspectionsService } from '../../../services/inspections.service';
import { OwnCarService } from '../../../services/own-car.service';
import { NotesService } from '../../../services/notes.service';
import { SupportTicketService } from '../../../services/support-ticket.service';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { weekdayName } from '../../../utils/payout-periods';
import type { MenuArea } from './menu-plan';

/** Rota do cartão → a linha dele. `null`: não deu para saber, e o cartão usa a linha fixa. */
export type MenuLine = Readonly<Record<string, string | null>>;

/** Mais que isto e o cartão fica com a linha fixa: ninguém espera número no menu. */
const LIMIT_MS = 5_000;

const counted = (n: number, none: string, one: string, many = one): string =>
  n <= 0 ? none : `${n} ${n === 1 ? one : many}`;

/** "R$ 186,40 hoje"; sem o valor do servidor, o cartão fica com a linha fixa. */
const todayLine = (cents: number): string | null =>
  Number.isFinite(cents) ? `${brl(cents)} hoje` : null;

/** "Vence hoje", "Vence sábado" ou "Vence em 28/12". */
export function dueLine(dueDate: string, today: string): string {
  if (dueDate === today) return 'Vence hoje';
  if (dueDate === addDays(today, 1)) return 'Vence amanhã';
  return daysBetween(today, dueDate) < 7
    ? `Vence ${weekdayName(dueDate)}`
    : `Vence em ${ddmm(dueDate)}`;
}

/**
 * O número vivo dos cartões do Menu, pelos serviços das próprias telas. Ninguém pediu essas
 * leituras, então o HTTP delas não mostra aviso de erro (`OWNED_HTTP_ERRORS`): o que falha vira a
 * linha fixa do cartão. Fica no pedaço da folha, fora do bundle inicial.
 */
@Injectable({ providedIn: 'root' })
export class MenuLines {
  private readonly quiet = Injector.create({
    parent: inject(Injector),
    providers: [
      { provide: HttpClient, useFactory: quietHttp },
      NotesService,
      InspectionsService,
      FinesService,
      DriverProfileService,
      HttpDriverFinanceSource,
      AdminChargesService,
      SupportTicketService,
      OwnCarService,
    ],
  });

  /** Cada linha chega quando chega; uma não espera a outra. `routes`: os cartões que estão na folha. */
  read(area: MenuArea, routes: readonly string[]): Observable<MenuLine> {
    const today = todayInBusinessTz();
    if (area === 'driver') return merge(this.driver(today), this.rent(today));
    if (area === 'ownCar') return merge(this.driver(today), this.ownCar());
    return area === 'admin' ? this.admin() : this.company(today, routes);
  }

  private company(today: string, routes: readonly string[]): Observable<MenuLine> {
    const dueToday = { dateField: 'DUE', from: today, to: today, status: 'OPEN', size: 1 } as const;
    return merge(
      routes.includes('/anotacoes')
        ? line('/anotacoes', this.quiet.get(NotesService).list(dueToday), ({ total }) =>
            counted(total, 'Nada para hoje', 'para hoje'),
          )
        : EMPTY,
      routes.includes('/multas')
        ? line('/multas', this.quiet.get(FinesService).summary(), ({ openCount }) =>
            counted(openCount, 'Nenhuma em aberto', 'em aberto'),
          )
        : EMPTY,
      routes.includes('/vistorias')
        ? line('/vistorias', this.quiet.get(InspectionsService).summary(), ({ submitted }) =>
            counted(submitted, 'Nada para aprovar', 'para aprovar'),
          )
        : EMPTY,
    );
  }

  private driver(today: string): Observable<MenuLine> {
    const source = this.quiet.get(HttpDriverFinanceSource);
    const goal = ({ goals }: DriverDashboardData): string | null =>
      goals && (goals.goal ? `${goals.today.percent}% do dia` : 'Defina a meta do dia');
    const none = { '/meu-painel/ganhos': null, '/meu-painel/custos': null, '/meu-painel/metas': null };
    return settled(
      source.dashboard(today, today).pipe(
        map((data) => ({
          '/meu-painel/ganhos': todayLine(data.today.incomeCents),
          '/meu-painel/custos': todayLine(data.today.expenseCents),
          '/meu-painel/metas': goal(data),
        })),
      ),
      none,
    );
  }

  private rent(today: string): Observable<MenuLine> {
    const source = this.quiet.get(HttpDriverFinanceSource);
    return line('/alugueis', source.context(), ({ rental }) =>
      rental?.nextCharge ? dueLine(rental.nextCharge.dueDate, today) : null,
    );
  }

  private ownCar(): Observable<MenuLine> {
    return line('/meu-carro', this.quiet.get(OwnCarService).get(), (car) =>
      car ? kmText(car.hodometer) : 'Cadastre o seu carro',
    );
  }

  private admin(): Observable<MenuLine> {
    const failed = { tab: 'FAILED', includeInternal: false, size: 1 } as const;
    return merge(
      line('/admin/cobrancas', this.quiet.get(AdminChargesService).list(failed), (page) =>
        counted(page.failedCount, 'Nenhuma parada', 'parada', 'paradas'),
      ),
      line(
        '/admin/suporte',
        this.quiet.get(SupportTicketService).adminList({ status: 'OPEN', size: 1 }),
        ({ total }) => counted(total, 'Nenhum aberto', 'aberto', 'abertos'),
      ),
    );
  }
}

function quietHttp(): HttpClient {
  const handler = inject(HttpHandler);
  return new HttpClient({
    handle: (req) => handler.handle(req.clone({ context: req.context.set(OWNED_HTTP_ERRORS, true) })),
  });
}

function line<T>(route: string, from: Observable<T>, text: (value: T) => string | null) {
  return settled(from.pipe(map((value): MenuLine => ({ [route]: text(value) }))), { [route]: null });
}

function settled(from: Observable<MenuLine>, failed: MenuLine): Observable<MenuLine> {
  return from.pipe(
    timeout(LIMIT_MS),
    catchError(() => of(failed)),
  );
}
