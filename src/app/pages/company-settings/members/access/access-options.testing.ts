import { STAFF_SETS } from '../../../../services/staff-access.testing';
import type {
  AccessLevel,
  AccessOption,
  AccessOptions,
  AccessSet,
} from '../../../../types/staff-access-options.types';

const LEVELS: readonly AccessLevel[] = ['NONE', 'VIEW', 'MANAGE'];
const ALWAYS_SEEN: readonly AccessLevel[] = ['VIEW', 'MANAGE'];

const area = (
  key: string,
  name: string,
  levels: readonly AccessLevel[] = LEVELS,
  mustSee: AccessOption['mustSee'] = {},
): AccessOption => ({ key, name, action: false, area: null, levels, mustSee });
const act = (key: string, name: string, of: string | null): AccessOption => ({
  key,
  name,
  action: true,
  area: of,
  levels: ['NONE', 'ON'],
  mustSee: {},
});

const MONEY = ['CHARGES', 'EXPENSES'];

/** What `GET /members/access-options` answers, in the order of the server's catalog. */
export const ACCESS_OPTIONS: AccessOptions = {
  permissions: [
    area('CHARGES', 'Cobranças e caução'),
    area('EXPENSES', 'Gastos, IPVA, seguro e financiamento'),
    area('PAYOUTS', 'Repasses aos proprietários', LEVELS, { VIEW: MONEY, MANAGE: MONEY }),
    area('REPORTS', 'Painel e relatórios', ['NONE', 'VIEW'], { VIEW: MONEY }),
    area('FINES', 'Multas', ALWAYS_SEEN),
    area('VEHICLES', 'Carros', ALWAYS_SEEN, { MANAGE: ['EXPENSES'] }),
    area('DRIVERS', 'Motoristas', ALWAYS_SEEN),
    area('RENTALS', 'Aluguéis', ALWAYS_SEEN, { MANAGE: ['CHARGES'] }),
    area('MAINTENANCE', 'Manutenções', ALWAYS_SEEN, { MANAGE: ['EXPENSES'] }),
    area('INSPECTIONS', 'Vistorias e sinistros', ALWAYS_SEEN, { MANAGE: ['EXPENSES'] }),
    area('NOTES', 'Anotações'),
    act('CHARGE_DISCOUNT_CANCEL', 'Dar desconto e cancelar cobrança', 'CHARGES'),
    act('CHARGE_RETRY', 'Cobrar de novo e conferir no Asaas', 'CHARGES'),
    act('FINE_PAID_LOOKUP', 'Fazer consulta paga de multas', 'FINES'),
    act('RENTAL_CANCEL', 'Cancelar aluguel', 'RENTALS'),
    act('VEHICLE_SELL', 'Vender carro', 'VEHICLES'),
    act('RECORD_DELETE', 'Excluir registros', null),
  ],
  startingPoints: [
    { name: 'Financeiro', permissions: STAFF_SETS.Financeiro as AccessSet },
    { name: 'Administrativo', permissions: STAFF_SETS.Administrativo as AccessSet },
  ],
};
