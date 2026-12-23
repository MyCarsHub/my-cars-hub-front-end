import { ValidatorFn, Validators } from '@angular/forms';

/**
 * `Validators.pattern` que não cobra o valor gravado no servidor: só o que o usuário digitou
 * nesta tela precisa estar no formato (vazio sempre passa, como no `pattern`).
 */
export function patternUnlessStored(stored: () => string, pattern: RegExp): ValidatorFn {
  const check = Validators.pattern(pattern);
  return (control) => {
    const value = (control.value as string | null)?.trim() ?? '';
    return value !== '' && value === stored() ? null : check(control);
  };
}
