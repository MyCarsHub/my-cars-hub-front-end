import type { RentalAction } from './components/rental-records';

/** O que o diálogo de iniciar, cancelar e excluir diz na lista de Aluguéis. */

const KEPT =
  'as vencidas e não pagas permanecem cobráveis; as já pagas permanecem e não são estornadas.';

/** `undo`: no visual novo dá para desfazer a exclusão. */
export function actionMessage(action: RentalAction | null, undo: boolean): string {
  switch (action) {
    case 'activate':
      return 'Deseja marcar este aluguel como ativo agora?';
    case 'cancel':
      return `Tem certeza que deseja cancelar este aluguel? As cobranças em aberto que ainda não venceram serão apagadas no Asaas; ${KEPT}`;
    case 'delete':
      return `${undo ? '' : 'Tem certeza que deseja excluir este aluguel? '}As cobranças em aberto que ainda não venceram serão apagadas no Asaas; ${KEPT} ${undo ? 'Você tem 5 segundos para desfazer.' : 'Esta ação não pode ser desfeita.'}`;
    default:
      return '';
  }
}

export const actionVariant = (action: RentalAction | null): 'info' | 'danger' =>
  action === 'delete' || action === 'cancel' ? 'danger' : 'info';

export function actionLabel(action: RentalAction | null): string {
  switch (action) {
    case 'activate':
      return 'Iniciar';
    case 'cancel':
      return 'Cancelar aluguel';
    case 'delete':
      return 'Excluir';
    default:
      return 'Confirmar';
  }
}
