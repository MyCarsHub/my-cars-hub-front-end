import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl } from '@angular/forms';
import { take } from 'rxjs';
import { SERVER_ERROR_KEY, ServerFieldError } from './validation-messages';

/**
 * Contract shipped by the backend (commit `3983cfc`). Three shapes only:
 * 1. Bean Validation (400): `{ message, errors[], fieldErrors }` — `fieldErrors` always present.
 * 2. Business rule bound to a field (400/409): `{ message, fieldErrors }` with exactly one
 *    entry whose value is IDENTICAL to `message` — show one or the other, never both.
 * 3. Everything else: `{ message }`, with `fieldErrors` absent (not null).
 *
 * The backend never sends `error` or `exception`.
 *
 * `code` is the one exception to shape 3 and vem das recusas escritas dentro dos
 * filtros (`JwtAuthFilter`, impersonação: `IMPERSONATION_READ_ONLY`,
 * `IMPERSONATION_INVALID_TOKEN`, …; `StaffScopeFilter`: `STAFF_NO_ACCESS`), que
 * não passam pelo `GlobalExceptionHandler`. Ausente em quase todo o resto — trate
 * sempre como opcional.
 */
export interface ApiErrorBody {
  message?: string;
  code?: string;
  errors?: ReadonlyArray<{ field?: string; message?: string }>;
  fieldErrors?: Record<string, string>;
}

export interface ParsedApiError {
  status: number;
  /** Backend `message`, or `null` when absent / not a JSON body. */
  message: string | null;
  /** Backend `code`, or `null` — presente nas recusas dos filtros (ver `ApiErrorBody`). */
  code: string | null;
  /** Never null — empty object when the backend omitted the key. */
  fieldErrors: Readonly<Record<string, string>>;
  hasFieldErrors: boolean;
}

export interface ApplyFieldErrorsResult {
  /** Control paths that were matched and flagged. */
  applied: string[];
  /** `fieldErrors` entries with no matching control — must be surfaced by the screen. */
  unmatched: Record<string, string>;
}

const DEFAULT_FALLBACK = 'Não foi possível concluir a operação.';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Objeto SIMPLES: literal do código ou saída de `JSON.parse`. É o que distingue o
 * envelope do backend de um objeto que o NAVEGADOR pôs em `HttpErrorResponse.error`
 * quando a requisição nem chegou a ter resposta — `TypeError('Failed to fetch')` no
 * fetch, `ProgressEvent` no XHR.
 *
 * `isRecord` não serve para essa distinção: um `Error` é objeto, não-nulo e não-array,
 * então passava, e `body['message']` entregava a string do motor de JavaScript como se
 * fosse a `message` do backend. O banner mostrava "Failed to fetch" e o fallback em
 * português do chamador nunca era alcançado (FIX-0050).
 *
 * Nenhum envelope legítimo é perdido: todo corpo do backend chega por `JSON.parse`, que
 * só produz objetos simples.
 */
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function readFieldErrors(body: Record<string, unknown>): Record<string, string> {
  const raw = body['fieldErrors'];
  if (!isRecord(raw)) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string' && value.length > 0) out[key] = value;
  }
  return out;
}

/**
 * Requisições feitas com `responseType: 'text'` — todo DELETE do app, porque o backend
 * responde 204 sem corpo — entregam o corpo de ERRO **sem parse**: o Angular só roda
 * `JSON.parse` quando o responseType é `'json'` (verificado em @angular/common 21.1.5,
 * `FetchBackend.parseBody` e `HttpXhrBackend`). O envelope chega então como a string
 * literal `{"message":"..."}`, e sem reinterpretá-la o usuário lê o JSON cru na tela.
 *
 * Só objetos são reinterpretados: texto puro ("Erro interno"), JSON escalar ou array
 * continuam sendo a própria mensagem, como antes.
 */
function reviveJsonEnvelope(body: string): unknown {
  try {
    const parsed: unknown = JSON.parse(body);
    return isRecord(parsed) ? parsed : body;
  } catch {
    return body;
  }
}

/** Normalises the shape of any HTTP error into the backend contract above. */
export function parseApiError(error: unknown): ParsedApiError {
  const status = error instanceof HttpErrorResponse ? error.status : 0;
  const raw = error instanceof HttpErrorResponse ? error.error : undefined;
  const body = typeof raw === 'string' && raw.length > 0 ? reviveJsonEnvelope(raw) : raw;

  if (typeof body === 'string' && body.length > 0) {
    return { status, message: body, code: null, fieldErrors: {}, hasFieldErrors: false };
  }
  // Corpo que não veio do backend (ver `isPlainRecord`) é tratado como ausência de
  // corpo: sem mensagem, para o chamador cair no próprio fallback em português.
  if (!isPlainRecord(body)) {
    return { status, message: null, code: null, fieldErrors: {}, hasFieldErrors: false };
  }

  const fieldErrors = readFieldErrors(body);
  return {
    status,
    // Em branco vale como ausente: a tela que decide por "há erro?" não pode receber um texto vazio.
    message: typeof body['message'] === 'string' && body['message'].trim() ? body['message'] : null,
    code: typeof body['code'] === 'string' && body['code'].length > 0 ? body['code'] : null,
    fieldErrors,
    hasFieldErrors: Object.keys(fieldErrors).length > 0,
  };
}

/** O `code` do `StaffScopeFilter`: a permissão da pessoa não cobre a rota. */
const STAFF_NO_ACCESS = 'STAFF_SCOPE_FORBIDDEN';

/**
 * LEITURA recusada porque a pessoa da equipe não tem esse acesso: tentar de novo não muda nada. A
 * tela trata como parte que não é dela (texto neutro, sem aviso vermelho, sem "Tentar novamente",
 * sem zero inventado), nunca como falha. A requisição precisa de `OWNED_HTTP_ERRORS`, senão o
 * interceptor ainda avisa "Acesso negado".
 *
 * Só com o código da equipe: um 403 sem ele (vínculo revogado, rota de suporte, proxy) é falha.
 */
export function isNoAccess(error: unknown): boolean {
  const { status, code } = parseApiError(error);
  return status === 403 && code === STAFF_NO_ACCESS;
}

/** A frase do nosso servidor; `null` quando o corpo é de outro (HTML de proxy, texto solto, nada). */
export function serverSentence(error: unknown): string | null {
  const raw: unknown = error instanceof HttpErrorResponse ? error.error : null;
  const body = typeof raw === 'string' ? reviveJsonEnvelope(raw) : raw;
  return isPlainRecord(body) ? parseApiError(error).message : null;
}

/**
 * O motivo de um 403 dado pelo nosso servidor, para a tela mostrar como veio e sem "Tente de novo":
 * repetir não muda a resposta. `null` = trate como falha comum.
 */
export function refusalMessage(error: unknown): string | null {
  return error instanceof HttpErrorResponse && error.status === 403 ? serverSentence(error) : null;
}

/**
 * Num pedido `responseType: 'blob'` o corpo do ERRO também chega como arquivo. Devolve o mesmo erro
 * com o corpo em texto, pronto para as funções daqui; sem conseguir ler, devolve o original.
 */
export function withReadableBody(error: unknown): Promise<unknown> {
  if (!(error instanceof HttpErrorResponse) || !(error.error instanceof Blob)) {
    return Promise.resolve(error);
  }
  const { status, statusText, headers, url } = error;
  const file: Blob = error.error;
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(error);
    reader.onload = () =>
      resolve(
        new HttpErrorResponse({
          status,
          statusText,
          headers,
          url: url ?? undefined,
          error: `${reader.result}`,
        }),
      );
    reader.readAsText(file);
  });
}

/**
 * Converts a backend field key into an Angular control path.
 * `address.zipCode` → `address.zipCode`; `signers[0].name` → `signers.0.name`.
 */
export function toControlPath(fieldKey: string): string {
  return fieldKey.replace(/\[(\d+)\]/g, '.$1').replace(/^\.+|\.+$/g, '');
}

/**
 * O controle que a chave do backend endereça — **e só quando é uma folha**.
 *
 * `root.get()` devolve o que encontrar, inclusive `FormGroup`/`FormArray`. Aceitar
 * isso como casamento fazia o erro sumir por completo: o `serverError` ia parar num
 * nó que nenhum `<app-form-field>` renderiza, `unmatched` ficava vazio,
 * `formLevelMessage` devolvia `null` e o toast do interceptor já tinha sido suprimido
 * pelo `claim()` — o usuário clicava em salvar e não acontecia nada. Foi o que ocorreu
 * com o 409 de CPF duplicado antes de a chave virar `document.value`.
 *
 * Devolver `null` para nó com filhos joga a chave em `unmatched`, e a mensagem ao menos
 * aparece no banner: falhar alto em vez de falhar calado (FIX-0060). O duck-typing de
 * `.controls` é o mesmo idioma que `clearServerErrors` já usa neste arquivo.
 */
function findControl(root: AbstractControl, fieldKey: string): AbstractControl | null {
  const control = root.get(toControlPath(fieldKey));
  if (!control) return null;
  const isLeaf = (control as { controls?: unknown }).controls === undefined;
  return isLeaf ? control : null;
}

/**
 * Distributes backend `fieldErrors` onto the matching controls of `root` under the
 * `serverError` validator key, marking each as touched so the inline message renders.
 * Each flagged control clears itself on the next value change (one-shot, self-completing).
 */
export function applyFieldErrors(
  root: AbstractControl,
  fieldErrors: Readonly<Record<string, string>>,
): ApplyFieldErrorsResult {
  const applied: string[] = [];
  const unmatched: Record<string, string> = {};

  for (const [key, message] of Object.entries(fieldErrors)) {
    const control = findControl(root, key);
    if (!control) {
      unmatched[key] = message;
      continue;
    }

    const serverError: ServerFieldError = { message };
    control.setErrors({ ...(control.errors ?? {}), [SERVER_ERROR_KEY]: serverError });
    control.markAsTouched();
    applied.push(toControlPath(key));

    // Self-completing: dies with the form, no takeUntilDestroyed needed.
    control.valueChanges.pipe(take(1)).subscribe(() => clearServerErrors(control));
  }

  return { applied, unmatched };
}

/** What the server said about this field; for a field that is not an `app-form-field` (a date). */
export function serverErrorOf(control: AbstractControl | null): string | null {
  const error: unknown = control?.errors?.[SERVER_ERROR_KEY];
  return isRecord(error) && typeof error['message'] === 'string' ? error['message'] : null;
}

/**
 * Removes every `serverError` flag under `control` and lets the real validators
 * recompute. Call before re-submitting so stale server messages don't linger.
 */
export function clearServerErrors(control: AbstractControl): void {
  const children = (control as { controls?: unknown }).controls;

  if (Array.isArray(children)) {
    for (const child of children) clearServerErrors(child as AbstractControl);
  } else if (isRecord(children)) {
    for (const child of Object.values(children)) clearServerErrors(child as AbstractControl);
  }

  if (control.errors && SERVER_ERROR_KEY in control.errors) {
    const rest = Object.fromEntries(
      Object.entries(control.errors).filter(([key]) => key !== SERVER_ERROR_KEY),
    );
    control.setErrors(Object.keys(rest).length > 0 ? rest : null);
    control.updateValueAndValidity({ emitEvent: true });
  }
}

/**
 * The message a screen should render in its form-level banner.
 * Returns `null` when everything was already shown inline — shape 2 repeats the
 * field message in `message`, so rendering both makes the user read it twice.
 */
export function formLevelMessage(
  parsed: ParsedApiError,
  result: ApplyFieldErrorsResult,
  fallback: string = DEFAULT_FALLBACK,
): string | null {
  const unmatched = Object.values(result.unmatched);
  if (unmatched.length > 0) return unmatched.join(' ');
  if (parsed.hasFieldErrors) return null;
  return parsed.message ?? fallback;
}

/** Human message for a screen that has no form to distribute errors into. */
export function flatErrorMessage(
  parsed: ParsedApiError,
  fallback: string = DEFAULT_FALLBACK,
): string {
  const values = Object.values(parsed.fieldErrors);
  if (values.length > 0) return values.join(' ');
  return parsed.message ?? fallback;
}

/** Last-resort copy per status, used by the interceptor safety net. */
export function fallbackMessageForStatus(status: number): string {
  switch (status) {
    case 404:
      return 'Registro não encontrado.';
    case 409:
      return 'Este registro já existe ou está em uso.';
    case 429:
      return 'Muitas tentativas. Aguarde alguns instantes e tente novamente.';
    default:
      return DEFAULT_FALLBACK;
  }
}
