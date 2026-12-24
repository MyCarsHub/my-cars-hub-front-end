import type { WriteWords } from '../../services/record-write';
import { fullDate } from '../../utils/owners-view';

/** O que cada escrita do sinistro diz quando falha. */
export const INCIDENT_WRITES = {
  save: { maybe: 'O sinistro pode ter sido salvo.', refused: 'Não foi possível salvar o sinistro.' },
  file: { maybe: 'O arquivo pode ter sido enviado.', refused: 'Não foi possível enviar o arquivo.' },
  status: { maybe: 'A situação pode ter mudado.', refused: 'Não foi possível atualizar a situação do sinistro.' },
  remove: { maybe: 'O sinistro pode ter sido excluído.', refused: 'Não foi possível excluir.' },
} as const satisfies Record<string, WriteWords>;

/** "Sinistro de 07/12": de qual sinistro o aviso fala quando a tela dele já fechou. Sem dado de terceiro. */
export function incidentName(occurredAt: string): string {
  return `Sinistro de ${fullDate(occurredAt).slice(0, 5)}`;
}
