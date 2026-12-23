import { Observable, catchError, map, of } from 'rxjs';

import { isNoAccess } from '../../../services/api-error';

/** `null` = o acesso da pessoa não cobre a leitura: ela não vê o bloco. `'failed'` = pode tentar de novo. */
export type Answer<T> = T | 'failed' | null;

/** Uma leitura que não derruba a página: só o "sem acesso" da equipe vira `null`, o resto é falha. */
export function answer<T>(source: Observable<T>): Observable<Answer<T>> {
  return source.pipe(
    map((value): Answer<T> => value),
    catchError((err: unknown) => of<Answer<T>>(isNoAccess(err) ? null : 'failed')),
  );
}
