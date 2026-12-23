/**
 * An amount never breaks across lines: not after "R$", and not between the sign and the "R$". For
 * texts that already have the amount written in them; what is not money is left as it came.
 */
export function unbrokenMoney(text: string): string {
  return text.replace(
    /([-+])?(\s?)R\$\s(?=\d)/g,
    (_, sign: string | undefined, gap: string) =>
      `${sign ? sign + (gap ? '\u00a0' : '\u2060') : gap}R$\u00a0`,
  );
}
