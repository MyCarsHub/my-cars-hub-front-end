import { inject, signal } from '@angular/core';

import { NotificationService } from '../../services/notification.service';

/**
 * Um formulário de edição com o `app-documents-card` dentro: salvar sai da tela, e sair interrompe o
 * arquivo que está subindo. Enquanto ele sobe, o salvar espera e diz por quê.
 *
 *   protected readonly upload = new UploadHold();
 *   if (this.upload.holds()) return;
 */
export class UploadHold {
  private readonly notifications = inject(NotificationService);
  /** Ligue em `(uploadingChange)` do card. */
  readonly going = signal(false);

  holds(): boolean {
    if (this.going()) this.notifications.info('Um arquivo ainda está subindo. Salve quando ele terminar.');
    return this.going();
  }
}

/** O mesmo motivo, no Resumo e na barra do celular do `app-form-board`. */
export const UPLOAD_NOTE = { label: 'Enviando o arquivo', text: 'Salve quando terminar' } as const;
