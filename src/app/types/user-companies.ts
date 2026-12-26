export type UserCompanies = {
    companyId: string;
    companyName: string;
    role: 'OWNER' | 'MANAGER' | 'STAFF' | 'DRIVER' | 'VEHICLE_OWNER';
    /**
     * `companies.kind` (migration companies_kind): locadora ou espaço pessoal do motorista independente. Só para
     * montar a interface; o backend lê o tipo do banco. Ausente em sessões antigas = locadora.
     */
    kind?: 'RENTAL' | 'PERSONAL';
}
