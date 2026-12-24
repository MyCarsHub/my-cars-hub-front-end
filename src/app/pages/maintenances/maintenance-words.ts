import type { WriteWords } from '../../services/record-write';
import { clip } from '../../services/record-write';
import type { MaintenanceType } from '../../types/maintenance.types';
import { MAINTENANCE_TYPE_META } from '../../utils/status-maps';

/** O que cada escrita da manutenção diz quando falha. */
export const MAINTENANCE_WRITES = {
  save: { maybe: 'A manutenção pode ter sido salva.', refused: 'Não foi possível salvar a manutenção.' },
  file: { maybe: 'O arquivo pode ter sido enviado.', refused: 'Não foi possível enviar o documento.' },
  conclude: { maybe: 'A manutenção pode ter sido concluída.', refused: 'Não foi possível concluir a manutenção.' },
  cancel: { maybe: 'A manutenção pode ter sido cancelada.', refused: 'Não foi possível cancelar a manutenção.' },
  remove: { maybe: 'A manutenção pode ter sido excluída.', refused: 'Não foi possível excluir.' },
} as const satisfies Record<string, WriteWords>;

/** "Manutenção Troca de óleo": de qual manutenção o aviso fala quando a tela dela já fechou. */
export function maintenanceName(description: string): string {
  return `Manutenção ${clip(description.trim())}`;
}

/** O tipo por extenso, como o visual novo escreve. */
export function maintenanceTypeName(type: MaintenanceType): string {
  return type === 'OIL' ? 'Óleo e filtros' : MAINTENANCE_TYPE_META[type].label;
}
