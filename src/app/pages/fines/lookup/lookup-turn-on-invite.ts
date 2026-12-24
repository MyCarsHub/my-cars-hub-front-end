import { DestroyRef, Injector, Signal, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { SessionService } from '../../../services/session.service';
import { UiNext } from '../../../services/ui-next.service';
import { canTurnOn } from './fine-lookup-block-state';

/**
 * As outras telas podem convidar para ligar a busca automática? Só no visual novo, só o dono, e só
 * depois de o servidor dizer que ela pode ser ligada agora. Quem não é dono não gera pedido nenhum,
 * e uma leitura que falha é um convite que não aparece. Precisa de um contexto de injeção.
 */
export function injectTurnOnInvite(): Signal<boolean> {
  const injector = inject(Injector);
  const life = inject(DestroyRef);
  const next = inject(UiNext).on;
  const owner = inject(SessionService).getCompanyRoleFromToken() === 'OWNER';
  const invited = signal(false);
  let asked = false;
  effect(() => {
    if (!owner || !next() || asked) return;
    asked = true;
    untracked(() =>
      injector
        .get(FineLookupSettingsService)
        .get()
        .pipe(takeUntilDestroyed(life))
        .subscribe({
          next: (settings) => invited.set(canTurnOn(settings, owner)),
          error: () => undefined,
        }),
    );
  });
  return invited.asReadonly();
}
