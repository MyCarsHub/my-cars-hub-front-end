/** `GET /v1/company-history`: who did what in the company. Read only, Owner and Manager. */

export type HistoryWhoKind = 'PERSON' | 'SUPPORT' | 'SYSTEM';

/** The tabs: Dinheiro, Cadastros, Exclusões. */
export type HistoryType = 'MONEY' | 'RECORD' | 'DELETION';

export type HistoryRecordType =
  | 'RENTAL'
  | 'CHARGE'
  | 'DRIVER'
  | 'VEHICLE'
  | 'FINE'
  | 'MAINTENANCE'
  | 'INCIDENT'
  | 'INSPECTION'
  | 'INSURANCE'
  | 'FINANCING'
  | 'EXPENSE'
  | 'NOTE'
  | 'OWNER'
  | 'MEMBER'
  | 'INVITE';

export interface HistoryWho {
  readonly kind: HistoryWhoKind;
  readonly personId: string | null;
  readonly name: string;
  /** The name of the access the person had AT THAT MOMENT. `null` outside `PERSON`. */
  readonly accessName: string | null;
}

export interface HistoryRecord {
  readonly type: HistoryRecordType;
  /** `null` = the record no longer exists: the label stays, without a link. */
  readonly id: string | null;
  /** Only on `CHARGE`. */
  readonly rentalId: string | null;
  readonly label: string | null;
}

export interface HistoryChange {
  readonly label: string;
  /** Ready for the screen. `null` = there was no value. */
  readonly from: string | null;
  readonly to: string | null;
  /** It changed, and the value is not kept. */
  readonly hidden: boolean;
}

export interface HistoryEntry {
  /** An instant, with zone. */
  readonly occurredAt: string;
  readonly who: HistoryWho;
  readonly action: string;
  readonly type: HistoryType;
  readonly record: HistoryRecord | null;
  readonly amountCents: number | null;
  readonly changes: readonly HistoryChange[];
}

export interface HistorySummary {
  readonly total: number;
  readonly people: number;
  readonly money: number;
  readonly records: number;
  readonly deletions: number;
}

/** Who acted in the period, whatever the other filters are. */
export interface HistoryPerson {
  readonly personId: string;
  readonly name: string;
  readonly accessName: string | null;
  readonly actions: number;
}

export interface CompanyHistoryPage {
  readonly content: readonly HistoryEntry[];
  readonly page: number;
  readonly size: number;
  readonly total: number;
  /** The period the server used, `yyyy-MM-dd`. */
  readonly from: string;
  readonly to: string;
  /** First day with any act of this company. `null` = none yet. */
  readonly historyStartsOn: string | null;
  /** Ignores the tab (`type`), so the counts stay put while one is open. */
  readonly summary: HistorySummary;
  readonly people: readonly HistoryPerson[];
}

export interface CompanyHistoryQuery {
  readonly from: string;
  readonly to: string;
  readonly personId?: string;
  readonly who?: Exclude<HistoryWhoKind, 'PERSON'>;
  readonly type?: HistoryType;
  readonly q?: string;
  readonly page: number;
  readonly size: number;
}

/** `GET /v1/company-history/people/{personId}`: the sheet of a person. */
export interface PersonHistoryResponse {
  readonly personId: string;
  readonly name: string;
  readonly actionsThisMonth: number;
  readonly lastActionAt: string | null;
  readonly latest: readonly HistoryEntry[];
}
