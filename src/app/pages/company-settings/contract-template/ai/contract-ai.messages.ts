import { HttpErrorResponse } from '@angular/common/http';
import { PARTY_FIELD_LABELS } from '../contract-party-fields';

/**
 * Texto do consentimento, VERSÃO 3 (17/11: nomes e endereços também vão mascarados, e a tela mostra
 * o contrato real com a versão mascarada em «Ver como a IA recebe»). Nomeia o provedor e o país,
 * porque o consentimento é a base da transferência internacional (LGPD art. 33, VIII) e ela exige
 * informação prévia.
 * O servidor só aceita a versão de APP_CONTRACTS_AI_CONSENT_VERSION: mudar este texto exige
 * subir aquela variável junto, senão o aceite fica registrado com a versão do texto antigo.
 * Tem de bater com a seção 6 da Política de Privacidade.
 */
export const AI_SEND_NOTICE = {
  sent: 'O texto do seu contrato, já mascarado (toque em «Ver como a IA recebe» para ver exatamente o que sai daqui), será enviado à Anthropic (serviço de IA Claude), nos Estados Unidos, para localizar nomes, valores e datas.',
  transfer:
    'O texto sai do Brasil com base no seu consentimento (LGPD, art. 33, VIII) e nas garantias contratuais da Anthropic, que não usa o texto para treinar modelos e o apaga em até 30 dias. Pelas regras da própria Anthropic, a exceção é o conteúdo que a lei obrigue a guardar ou que os sistemas automáticos de segurança dela sinalizem como possível violação da política de uso, que pode ser guardado por até 2 anos.',
  hidden:
    'Vão escondidos, quando identificados: nomes de pessoas e de empresas, endereços, CPF, CNPJ, telefone, e-mail, placa, CEP, chassi, RG, Renavam e outros números. Vão em claro: datas, valores e o resto do texto. Um nome escrito sem rótulo nem documento ao lado pode não ser identificado e ir em claro: confira em «Ver como a IA recebe».',
  /** As duas metades de `hidden`, para a tela que mostra cada uma numa linha. */
  masked:
    'Vão escondidos, quando identificados: nomes de pessoas e de empresas, endereços, CPF, CNPJ, telefone, e-mail, placa, CEP, chassi, RG, Renavam e outros números.',
  inClear:
    'Vão em claro: datas, valores e o resto do texto. Um nome escrito sem rótulo nem documento ao lado pode não ser identificado e ir em claro: confira em «Ver como a IA recebe».',
  policyLabel: 'Leia a seção 6 da Política de Privacidade',
  policyHref: '/politica-de-privacidade#analise-de-contrato-com-ia',
  consent:
    'Li o texto e as informações acima e autorizo o envio deste texto à Anthropic, nos Estados Unidos, para análise.',
} as const;

export const LEGAL_DISCLAIMER =
  'O MyCarsHub não valida as cláusulas. Se tiver dúvida, peça para o seu advogado revisar.';

/** Códigos de `failureCode` do rascunho (status FAILED). */
const FAILURE_MESSAGES: Record<string, string> = {
  AI_DISABLED: 'A análise com IA está indisponível no momento.',
  AI_TIMEOUT: 'A análise demorou mais do que o esperado. Tente de novo em instantes.',
  AI_INVALID_RESPONSE: 'Não conseguimos entender a resposta da análise. Tente de novo.',
  NO_VALID_SUGGESTIONS:
    'Não encontramos nomes, valores ou datas para virar campos neste arquivo. Tente montar do zero.',
  SCANNED_PDF:
    'Este arquivo parece ser uma imagem escaneada. Envie o contrato em Word (.docx), em PDF com texto ou em Markdown (.md).',
  FILE_INVALID:
    'Não foi possível ler este arquivo. Envie o contrato em Word (.docx), em PDF com texto ou em Markdown (.md).',
  CONSENT_REQUIRED: 'A análise exige a sua autorização. Envie o arquivo de novo e autorize o envio.',
  CONSENT_PROVIDER_CHANGED:
    'O serviço de IA que vai ler o contrato mudou depois da sua autorização. Nada foi enviado. Confira quem recebe o texto e autorize de novo.',
  DRAFT_EXPIRED: 'Esta análise expirou. Envie o arquivo de novo.',
};

const FAILURE_FALLBACK = 'Não foi possível ler este contrato. Tente de novo ou monte do zero.';

export function failureMessage(code: string | null): string {
  return (code && FAILURE_MESSAGES[code]) || FAILURE_FALLBACK;
}

/**
 * Outro arquivo da mesma empresa está sendo convertido (o servidor lê um Markdown por empresa por
 * vez). Frase nossa, calma, nos dois envios: o da adaptação e o do modelo manual.
 */
export const UPLOAD_BUSY_MESSAGE =
  'Estamos processando outro arquivo da sua empresa. Tente de novo em alguns segundos.';

/** Recusa de envio que tem frase própria aqui, acima da que o servidor mandar. */
export function uploadBusyMessage(err: unknown): string | null {
  return errorCode(err) === 'MARKDOWN_BUSY' ? UPLOAD_BUSY_MESSAGE : null;
}

/** Códigos de erro HTTP (corpo `{message, code}`) das chamadas do fluxo. */
const HTTP_MESSAGES: Record<string, string> = {
  AI_DISABLED: 'A análise com IA está indisponível no momento. Você pode montar o contrato do zero.',
  AI_BUSY: 'A análise está com muita fila agora. Tente de novo em alguns segundos.',
  DRAFT_LIMIT_REACHED:
    'Você já tem análises em andamento. Termine ou aguarde uma delas expirar antes de enviar outro arquivo.',
  PDF_NOT_SUPPORTED:
    'Arquivo em PDF ainda não dá para ler. Envie o contrato em Word (.docx) ou monte do zero.',
  INVALID_FILE_TYPE:
    'Envie o contrato em Word (.docx), em PDF com texto (.pdf) ou em Markdown (.md).',
  PDF_WITHOUT_TEXT:
    'Este PDF é uma imagem (foi digitalizado ou fotografado) e não tem texto que possamos ler. Envie o contrato em Word (.docx), em PDF com texto ou em Markdown (.md).',
  PDF_PROTECTED: 'Este PDF está protegido por senha. Envie uma cópia sem senha.',
  PDF_INVALID: 'Não foi possível ler este PDF. Envie o contrato em Word (.docx) ou em Markdown (.md).',
  PDF_TOO_COMPLEX: 'Este PDF é grande demais para ler. Envie o contrato em Word (.docx).',
  PDF_BUSY: 'Estamos lendo muitos PDFs agora. Tente de novo em alguns segundos.',
  MARKDOWN_INVALID: 'Não foi possível ler este arquivo Markdown. Salve o texto em UTF-8 e envie de novo.',
  MARKDOWN_TOO_COMPLEX: 'Este arquivo Markdown é grande demais para ler. Envie o contrato em Word (.docx).',
  MARKDOWN_BUSY: UPLOAD_BUSY_MESSAGE,
  FILE_REQUIRED: 'Escolha o arquivo do contrato antes de continuar.',
  FILE_TOO_LARGE: 'O arquivo é maior que 5 MB.',
  SUPPORT_SESSION_NOT_ALLOWED:
    'Em modo de suporte não dá para enviar o contrato da empresa para a IA.',
  CONTRACT_BASE_VERSION_CHANGED:
    'O modelo de contrato foi atualizado enquanto você montava. Já carregamos a versão nova: confira e salve de novo.',
  CONTRACT_BASE_UNKNOWN_CLAUSE:
    'Algumas cláusulas mudaram no modelo. Já atualizamos a lista: confira e salve de novo.',
  CONTRACT_BASE_FIXED_CLAUSE:
    'Algumas cláusulas mudaram no modelo. Já atualizamos a lista: confira e salve de novo.',
  CONTRACT_BASE_DUPLICATE_CLAUSE:
    'Algumas cláusulas mudaram no modelo. Já atualizamos a lista: confira e salve de novo.',
  CONTRACT_BASE_INVALID_REQUEST: 'Não foi possível salvar estas escolhas. Volte, confira as cláusulas e tente de novo.',
  CONTRACT_BASE_FORBIDDEN:
    'Só o dono ou o gerente da empresa pode salvar o contrato. Em modo de suporte, o contrato não pode ser alterado.',
  DOUBTS_PENDING: 'Ainda há dúvidas sem resposta.',
  DRAFT_ALREADY_SAVED: 'Este contrato já foi salvo.',
  DRAFT_FAILED: 'A análise deste arquivo falhou. Envie o arquivo de novo.',
  FILE_INVALID:
    'Não foi possível ler este arquivo. Envie o contrato em Word (.docx), em PDF com texto ou em Markdown (.md).',
  CONSENT_VERSION_MISMATCH:
    'O texto de autorização foi atualizado. Leia de novo e autorize para continuar.',
  CONSENT_TEXT_MISMATCH: 'O texto mudou desde que você o viu. Leia de novo e autorize.',
  CONSENT_PROVIDER_CHANGED:
    'O serviço de IA que vai ler o contrato mudou. Confira quem recebe o texto e autorize de novo.',
  CONSENT_INCOMPLETE: 'Não foi possível confirmar a autorização. Tente de novo.',
  DRAFT_NOT_AWAITING_CONSENT: 'Este arquivo já foi autorizado ou não está mais disponível.',
  DRAFT_EXPIRING: 'Este rascunho está expirando. Envie o arquivo de novo.',
  DRAFT_NOT_DISCARDABLE: 'A análise está em andamento. Aguarde terminar para descartar.',
  DRAFT_NOT_READY: 'A análise ainda não terminou.',
  DRAFT_CHANGED: 'O rascunho mudou em outra aba. Atualizamos a tela para você.',
  TEMPLATE_APPLY_FAILED:
    'Não foi possível aplicar os campos escolhidos ao contrato. Nada foi alterado.',
  TEMPLATE_UNKNOWN_PLACEHOLDER:
    'O contrato tem um campo entre chaves {{ }} que o sistema não reconhece. Corrija ou apague esse campo no Word e envie o arquivo de novo.',
  QUESTIONS_NOT_REVIEWED:
    'Esta tela está desatualizada. Atualize a página para ver as perguntas do contrato.',
  DECISION_NOT_CONFIRMED:
    'Esta tela está desatualizada. Atualize a página para responder às perguntas do contrato.',
  TEMPLATE_MALFORMED_PLACEHOLDER:
    'O contrato tem um campo entre chaves {{ }} incompleto ou escrito errado. Corrija esse campo no Word e envie o arquivo de novo.',
  TEMPLATE_NO_FIELDS:
    'Nenhum dado vai ser preenchido sozinho. Aceite pelo menos um campo antes de salvar.',
};

export function errorCode(err: unknown): string | null {
  if (!(err instanceof HttpErrorResponse)) return null;
  const body: unknown = err.error;
  if (body && typeof body === 'object' && 'code' in body) {
    const code = (body as { code?: unknown }).code;
    return typeof code === 'string' ? code : null;
  }
  return null;
}

/**
 * Recusas do arquivo em que a frase do servidor é a que vale (ex.: PDF digitalizado): ela diz o
 * motivo exato. A frase local acima fica de reserva para um corpo sem `message`.
 */
const SERVER_MESSAGE_CODES: ReadonlySet<string> = new Set([
  'INVALID_FILE_TYPE',
  'PDF_WITHOUT_TEXT',
  'PDF_PROTECTED',
  'PDF_INVALID',
  'PDF_TOO_COMPLEX',
  'PDF_BUSY',
  'MARKDOWN_INVALID',
  'MARKDOWN_TOO_COMPLEX',
]);
const SERVER_MESSAGE_MAX = 400;

function serverMessage(err: unknown): string | null {
  if (!(err instanceof HttpErrorResponse)) return null;
  const body: unknown = err.error;
  if (!body || typeof body !== 'object' || !('message' in body)) return null;
  const msg = (body as { message?: unknown }).message;
  if (typeof msg !== 'string') return null;
  const clean = safeText(msg).trim();
  return clean && clean.length <= SERVER_MESSAGE_MAX ? clean : null;
}

export function httpErrorMessage(err: unknown, fallback: string): string {
  const code = errorCode(err);
  if (code && SERVER_MESSAGE_CODES.has(code)) {
    const msg = serverMessage(err);
    if (msg) return msg;
  }
  if (code === 'AI_BUSY' && err instanceof HttpErrorResponse) {
    const secs = Number.parseInt(err.headers?.get('Retry-After') ?? '', 10);
    if (Number.isFinite(secs) && secs > 0) {
      return `A análise está com muita fila agora. Tente novamente em ${Math.min(secs, 300)} segundos.`;
    }
  }
  if (code && HTTP_MESSAGES[code]) return HTTP_MESSAGES[code];
  if (err instanceof HttpErrorResponse) {
    if (err.status === 413) return 'O arquivo é maior que 5 MB. Envie um arquivo menor.';
    if (err.status === 429)
      return 'Muitas análises seguidas. Aguarde alguns minutos e tente de novo.';
    if (err.status === 0)
      return 'Sem conexão com o servidor. Verifique a internet e tente de novo.';
  }
  return fallback;
}

export const CONFIRM_OVERWRITE_CODES: readonly string[] = [
  'ACTIVE_TEMPLATE_CHANGED',
  'ACTIVE_TEMPLATE_CHANGED_SINCE_ANALYSIS',
];

/**
 * Rótulos pt-BR dos campos da lista fechada (espelho de ContractFieldLabels no backend).
 * A API já devolve `fieldLabel`; este mapa cobre o que a tela mostra sem sugestão.
 */
export const FIELD_LABELS: Readonly<Record<string, string>> = {
  companyName: 'Nome da locadora',
  companyCnpj: 'CNPJ da locadora',
  companyPhone: 'Telefone da locadora',
  companyEmail: 'E-mail da locadora',
  companyAddress: 'Endereço da locadora',
  companyCep: 'CEP da locadora',
  companyCity: 'Cidade da empresa',
  companyRepresentative: 'Representante da locadora',
  companyRepresentativeRole: 'Cargo do representante',
  driverName: 'Nome do motorista',
  driverCpf: 'CPF do motorista',
  driverRg: 'RG do motorista',
  driverEmail: 'E-mail do motorista',
  driverPhone: 'Telefone do motorista',
  driverLicense: 'Número da CNH',
  driverLicenseCategory: 'Categoria da CNH',
  driverLicenseExpiry: 'Validade da CNH',
  driverAddress: 'Endereço do motorista',
  driverCep: 'CEP do motorista',
  driverNationality: 'Nacionalidade do motorista',
  driverMaritalStatus: 'Estado civil do motorista',
  driverReference1: 'Referência 1 do motorista',
  driverReference2: 'Referência 2 do motorista',
  driverReference3: 'Referência 3 do motorista',
  vehiclePlate: 'Placa',
  vehicleBrand: 'Marca',
  vehicleModel: 'Modelo',
  vehicleYear: 'Ano',
  vehicleColor: 'Cor',
  vehicleChassi: 'Chassi',
  vehicleRenavam: 'Renavam',
  vehicleMileage: 'Quilometragem do veículo',
  vehicleFuel: 'Combustível',
  vehicleFipeValue: 'Valor FIPE do veículo',
  insurerName: 'Seguradora',
  policyNumber: 'Número da apólice',
  insuranceDeductible: 'Franquia do seguro',
  insuranceCoverage: 'Cobertura do seguro',
  policyValidity: 'Vigência da apólice',
  rentalId: 'Número do contrato',
  contractDate: 'Data do contrato',
  startDate: 'Início do aluguel',
  endDate: 'Fim do aluguel',
  totalAmount: 'Valor total',
  caucaoAmount: 'Caução',
  periodRate: 'Valor por período',
  billingFrequency: 'Frequência de cobrança',
  initialKm: 'Km inicial',
  pickupDate: 'Data de retirada',
  firstPaymentDate: 'Data do primeiro pagamento',
  dailyInterest: 'Juros por dia de atraso',
  lateInterestPercent: 'Juros ao mês (%)',
  lateInterestTerms: 'Juros de mora (frase)',
  lateFine: 'Multa por atraso',
  franchiseKm: 'Km de franquia',
  returnFuelPolicy: 'Combustível na devolução',
  extraKmPrice: 'Preço do km excedente',
  lateFineTerms: 'Multa de mora (frase)',
  kmTerms: 'Cláusula de quilometragem',
  // Contrato de três partes (carro de terceiro): proprietário, administradora e rótulos.
  ...PARTY_FIELD_LABELS,
};

/** Rótulo pt-BR; nunca devolve o nome técnico cru. */
export function fieldLabel(field: string, apiLabel?: string | null): string {
  return apiLabel?.trim() || FIELD_LABELS[field] || 'Campo do contrato';
}

/**
 * Texto vindo de arquivo ou da API para exibicao: remove caracteres de controle e de
 * direcao (bidi) / largura zero, que permitem disfarcar o nome do arquivo ou o trecho.
 */
export function safeText(value: string | null | undefined): string {
  let out = '';
  for (const ch of value ?? '') {
    if (!isHiddenCode(ch.codePointAt(0) ?? 0, false)) out += ch;
  }
  return out;
}

/**
 * Como `safeText`, mas troca cada caractere escondido por um espaço em vez de tirá-lo: o
 * comprimento não muda, então as posições que a API manda (`protectedSpans`) continuam valendo.
 * Todos os códigos escondidos são de uma unidade UTF-16.
 */
export function safeTextSameLength(value: string | null | undefined): string {
  let out = '';
  for (const ch of value ?? '') {
    out += isHiddenCode(ch.codePointAt(0) ?? 0, false) ? ' ' : ch;
  }
  return out;
}

/**
 * Controle (C0/C1), hífen suave, largura zero e bidi. `keepLayout` preserva \n e \t, que o
 * texto do consentimento mostra como quebra real.
 */
function isHiddenCode(c: number, keepLayout: boolean): boolean {
  if (keepLayout && (c === 0x09 || c === 0x0a)) return false;
  return (
    c <= 0x1f ||
    (c >= 0x7f && c <= 0x9f) ||
    c === 0xad ||
    (c >= 0x200b && c <= 0x200f) ||
    (c >= 0x202a && c <= 0x202e) ||
    (c >= 0x2060 && c <= 0x2064) ||
    (c >= 0x2066 && c <= 0x2069) ||
    c === 0xfeff
  );
}

export interface TextSegment {
  text: string;
  marker: boolean;
}

/**
 * Para o texto EXATO do consentimento: preserva quebra de linha e tab, e torna VISÍVEIS os
 * caracteres de controle, largura zero e bidi como marcadores ⟦U+XXXX⟧ (só exibição).
 */
export function revealInvisible(value: string): { segments: TextSegment[]; invisible: number } {
  const text = value.replace(/\r\n/g, '\n');
  const segments: TextSegment[] = [];
  let buf = '';
  let invisible = 0;
  for (const ch of text) {
    if (isHiddenCode(ch.codePointAt(0) ?? 0, true)) {
      if (buf) segments.push({ text: buf, marker: false });
      buf = '';
      const hex = (ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0');
      segments.push({ text: `⟦U+${hex}⟧`, marker: true });
      invisible += 1;
    } else {
      buf += ch;
    }
  }
  if (buf) segments.push({ text: buf, marker: false });
  return { segments, invisible };
}
