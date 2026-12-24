import { Observable } from 'rxjs';

/**
 * Definição de UM slot esperado, na ordem em que deve aparecer.
 *
 * `gated` é DINÂMICO: o consumidor recalcula as defs quando o portão muda
 * (ex.: `isAppDriver` do motorista) e o card reage — inclusive no intervalo
 * entre o toque no slot e a escolha do arquivo, ver `onFileSelected()`.
 */
export interface DocumentSlotDef {
  kind: string;
  label: string;
  hint: string;
  required: boolean;
  /** Visual novo: o que o essencial vazio diz, em cinza, no lugar do vermelho "Falta enviar". */
  missingNote?: string;
  /** Ícone do slot nas linhas. Ausente = documento. */
  icon?: 'image';
  /** Portão fechado: veda envio novo; o slot só aparece se JÁ tem arquivo. */
  gated?: boolean;
  /** Mensagem inline quando um envio do kind vedado é recusado. */
  gatedRefusalMessage?: string;
  /**
   * Preparo do arquivo antes do envio. Só para o slot que PEDE: foto de veículo
   * comprime; documento nunca (ver a nota "NÃO COMPRIME" do card). Com `prepare`,
   * o teto vale para o arquivo PREPARADO, não para o que o usuário escolheu.
   */
  prepare?: (file: File) => Promise<File>;
  /** Teto próprio do tipo, quando é menor que `MAX_DOCUMENT_BYTES`. */
  maxBytes?: number;
  /** O mesmo teto, como o usuário lê nas mensagens. */
  maxLabel?: string;
}

/** O mínimo estrutural que o card precisa de um documento persistido. */
export interface DocumentLike {
  id: string;
  kind: string;
  kindLabel: string;
  fileName: string;
  sizeBytes: number;
  createdDate: string;
}

/**
 * As operações de dados do card, injetadas pelo consumidor — o card é dono do
 * FLUXO (assinatura, cancelamento/abort, erros, estados), nunca do endpoint.
 */
export interface DocumentsCardOps {
  list: () => Observable<DocumentLike[]>;
  upload: (kind: string, file: File) => Observable<DocumentLike>;
  remove: (doc: DocumentLike) => Observable<unknown>;
  signedUrl: (doc: DocumentLike) => Observable<{ url: string }>;
  /** `upload` e `remove` levam `ownedErrors()`: a falha delas só é dita aqui, inclusive a sem resposta. */
  ownsErrors?: boolean;
}

/** Um tipo de documento e o arquivo anexado sob ele. */
export interface DocumentSlot {
  kind: string;
  label: string;
  hint: string;
  required: boolean;
  missingNote?: string;
  icon?: 'image';
  /**
   * A REGRA DE PRODUTO é `maxPerKind` (1 por padrão — a CNH é um arquivo só,
   * frente e verso juntos). Continua lista porque o SERVIDOR ainda aceita N
   * por tipo e dado legado com mais de um arquivo precisa continuar visível e
   * removível — esconder o excedente tiraria do usuário a única forma de
   * resolvê-lo.
   */
  files: DocumentLike[];
  uploading: boolean;
  /**
   * `false` quando o slot só está visível porque JÁ tem arquivo, mas o portão
   * que autorizaria novos envios está fechado. Ver `slots()`.
   */
  uploadable: boolean;
  /**
   * Hierarquia visual do slot, em um lugar só para template e teste:
   * `gated` (portão fechado) > `filled` (tem arquivo) > `empty`.
   */
  state: 'empty' | 'filled' | 'gated';
}
