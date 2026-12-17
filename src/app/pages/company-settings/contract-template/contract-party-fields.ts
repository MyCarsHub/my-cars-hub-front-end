/**
 * Campos de PARTES do contrato de três partes (proprietário = LOCADOR, a locadora =
 * ADMINISTRADORA, motorista = LOCATÁRIO). Espelho de `ContractPartyKeys` e de
 * `ContractFieldLabels` do backend: o aluguel de carro de terceiro preenche estes campos e o
 * aluguel de carro próprio os deixa vazios (o parágrafo do proprietário sai do contrato).
 */

/** Rótulos e trechos que a cláusula usa no lugar de «LOCADORA»; nunca são dado de pessoa. */
export const PARTY_STRUCTURAL_KEYS: readonly string[] = [
  'partyMode',
  'operatorLabel',
  'lessorRef',
  'lessorRefStart',
  'onBehalfOfLessor',
  'vehicleProprietaryClause',
  'representingLessor',
  'ownerContacts',
];

/** Dado do proprietário (vazio no aluguel de carro próprio). */
export const PARTY_OWNER_KEYS: readonly string[] = [
  'ownerName',
  'ownerDocument',
  'ownerAddress',
  'ownerQualification',
  'ownerSignature',
  'ownerSignatureRule',
];

/** Dado da administradora: o nome da locadora ou o «Administradora» do cadastro do proprietário. */
export const PARTY_ADMINISTRATOR_KEYS: readonly string[] = [
  'administratorName',
  'administratorCnpj',
  'administratorAddress',
];

/**
 * Os únicos campos de partes que a pessoa (ou a IA) pode pôr no texto da empresa: dado literal
 * de pessoa. Espelho de `ContractPartyKeys.AI_SUGGESTIBLE`; qualificação e assinatura do
 * proprietário são frases prontas e ficam de fora, como os rótulos.
 */
export const PARTY_SUGGESTIBLE_KEYS: readonly string[] = [
  'ownerName',
  'ownerDocument',
  'ownerAddress',
  'administratorName',
  'administratorCnpj',
  'administratorAddress',
];

export const PARTY_KEYS: readonly string[] = [
  ...PARTY_STRUCTURAL_KEYS,
  ...PARTY_OWNER_KEYS,
  ...PARTY_ADMINISTRATOR_KEYS,
];

/** Rótulos pt-BR, iguais aos do backend (`ContractFieldLabels`). */
export const PARTY_FIELD_LABELS: Readonly<Record<string, string>> = {
  partyMode: 'Modo das partes (própria ou de terceiro)',
  operatorLabel: 'Rótulo de quem administra',
  lessorRef: 'O locador, no meio da frase',
  lessorRefStart: 'O locador, no início da frase',
  onBehalfOfLessor: 'Em nome e por conta do locador',
  vehicleProprietaryClause: 'Proprietário do veículo (trecho)',
  representingLessor: 'Representando o locador',
  ownerContacts: 'Contatos do proprietário',
  ownerName: 'Nome do proprietário',
  ownerDocument: 'CPF ou CNPJ do proprietário',
  ownerAddress: 'Endereço do proprietário',
  ownerQualification: 'Qualificação do proprietário',
  ownerSignature: 'Assinatura do proprietário',
  ownerSignatureRule: 'Linha da assinatura do proprietário',
  administratorName: 'Nome da administradora',
  administratorCnpj: 'CNPJ da administradora',
  administratorAddress: 'Endereço da administradora',
};

/** Exemplo de um aluguel de carro de terceiro (as três partes), como o preview do backend. */
export const PARTY_FIELD_EXAMPLES: Readonly<Record<string, string>> = {
  partyMode: 'de terceiro',
  operatorLabel: 'ADMINISTRADORA',
  lessorRef: 'o LOCADOR',
  lessorRefStart: 'O LOCADOR',
  onBehalfOfLessor: ', em nome e por conta do LOCADOR,',
  vehicleProprietaryClause: ', em nome do LOCADOR, proprietário do veículo,',
  representingLessor: ', neste ato representando o LOCADOR, em seu nome e por sua conta',
  ownerContacts: 'LOCADOR, proprietario@exemplo.com.br / (11) 97777-0000; ',
  ownerName: 'Paulo Souza',
  ownerDocument: '222.555.888-04',
  ownerAddress: 'Rua dos Pinheiros, 200, apto 12, Pinheiros, São Paulo/SP, CEP 05422-001',
  ownerQualification:
    'Paulo Souza, inscrito(a) no CPF sob o nº 222.555.888-04, com endereço em Rua dos Pinheiros, 200, São Paulo/SP.',
  ownerSignature: 'Paulo Souza, CPF 222.555.888-04',
  ownerSignatureRule: '______________________________',
  administratorName: 'Locadora Exemplo Ltda',
  administratorCnpj: '98.765.432/0001-10',
  administratorAddress: 'Av. Paulista, 1000, São Paulo/SP',
};

/** O texto usa algum campo de partes? Então é o contrato de três partes. */
export function usesPartyFields(text: string): boolean {
  return PARTY_KEYS.some((k) => text.includes(`{{${k}}}`));
}
