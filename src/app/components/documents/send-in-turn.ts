import { inject } from '@angular/core';
import { EMPTY, type Observable, concatMap, defer, from, tap, toArray } from 'rxjs';

import { NotificationService } from '../../services/notification.service';
import type { SameSession } from '../../services/still-here';

/**
 * Os arquivos escolhidos num cadastro sobem UM A UM, depois de o registro existir. O que subiu sai
 * da fila (`sent`), então tentar de novo manda só o que faltou. Quando `same()` deixa de valer (a
 * pessoa saiu da conta ou trocou de empresa), o que ainda esperava não sobe. Quem trocou de empresa
 * é avisado uma vez, só com a contagem; quem saiu da conta não ouve nada.
 */
export function injectSendInTurn() {
  const notifications = inject(NotificationService);
  return <T, R>(files: readonly T[], upload: (file: T) => Observable<R>, sent: (file: T) => void, same: SameSession): Observable<R[]> =>
    defer(() => {
      let missing = files.length;
      const tell = () => {
        if (missing === 0 || !same.companyChanged()) return;
        const what = missing === 1 ? '1 arquivo não terminou' : `${missing} arquivos não terminaram`;
        notifications.warning(`Você trocou de empresa e ${what} de subir.`);
      };
      const one = (file: T) =>
        upload(file).pipe(
          tap(() => {
            missing -= 1;
            sent(file);
          }),
        );
      return from(files).pipe(
        concatMap((file) => defer(() => (same() ? one(file) : EMPTY))),
        toArray(),
        tap({ next: tell, error: tell }),
      );
    });
}
