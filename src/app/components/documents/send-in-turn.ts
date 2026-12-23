import { EMPTY, type Observable, concatMap, defer, from, tap, toArray } from 'rxjs';

/**
 * Os arquivos escolhidos num cadastro sobem UM A UM, depois de o registro existir. O que subiu sai
 * da fila (`sent`), então tentar de novo manda só o que faltou. Quando `here()` deixa de valer (a
 * pessoa saiu da conta ou trocou de empresa), o que ainda esperava não sobe.
 */
export function sendInTurn<T>(
  files: readonly T[],
  upload: (file: T) => Observable<unknown>,
  sent: (file: T) => void,
  here: () => boolean,
): Observable<unknown> {
  return from(files).pipe(
    concatMap((file) => defer(() => (here() ? upload(file).pipe(tap(() => sent(file))) : EMPTY))),
    toArray(),
  );
}
