/** Acima disto o título da página pode parar nas 3 linhas: a tela repete o texto inteiro no corpo. */
const FITS = 54;

export function titleMayCut(title: string): boolean {
  return title.length > FITS;
}

/** Título comprido de um detalhe (visual novo): menor no celular e no máximo 3 linhas. */
export function titleSize(title: string): string {
  if (title.length <= 36) return '';
  return `[&_h1]:line-clamp-3 ${titleMayCut(title) ? 'max-lg:[&_h1]:text-2xl' : 'max-lg:[&_h1]:text-head-name'}`;
}
