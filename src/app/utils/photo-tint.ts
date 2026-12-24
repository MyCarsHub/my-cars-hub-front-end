/** Matiz (0 a 360) e saturação (0 a 100). A claridade é de quem pinta: o texto por cima é branco. */
export interface Tint {
  readonly hue: number;
  readonly saturation: number;
}

/** Lado da miniatura lida: a cor média não precisa de mais que isto. */
const SAMPLE_PX = 24;
/** Uma foto muito viva não pode virar um painel berrante, nem uma cinza ficar sem cor nenhuma. */
const SATURATION = { min: 6, max: 52 } as const;
const NEUTRAL: Tint = { hue: 240, saturation: 5 };

/** O que se escreve no cadastro ("Preto Ninja"), na ordem em que é procurado. */
const NAMED: readonly (readonly [RegExp, Tint])[] = [
  [/vermelh|vinho|bord[oôe]|gren[aá]|\bred\b/, { hue: 356, saturation: 48 }],
  [/laranja|cobre|orange/, { hue: 18, saturation: 50 }],
  [/amarel|dourad|bege|champ/, { hue: 42, saturation: 34 }],
  [/verde|green/, { hue: 140, saturation: 32 }],
  [/azul|blue|turquesa/, { hue: 216, saturation: 42 }],
  [/rox|violeta|lil[aá]s/, { hue: 270, saturation: 32 }],
  [/rosa|pink/, { hue: 336, saturation: 38 }],
  [/marrom|castanh|bronze/, { hue: 24, saturation: 28 }],
];

/** A tinta de quem não tem foto, ou de quem a foto não deixou ler. */
export function namedTint(color: string | null | undefined): Tint {
  const name = (color ?? '').toLowerCase();
  return NAMED.find(([words]) => words.test(name))?.[1] ?? NEUTRAL;
}

/** A cor que manda numa foto: a média em que o ponto colorido pesa mais que o cinza. */
export function tintOf(pixels: Uint8ClampedArray): Tint | null {
  let x = 0;
  let y = 0;
  let weight = 0;
  let saturation = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    const [hue, chroma] = hueOf(pixels[i], pixels[i + 1], pixels[i + 2]);
    const heavy = chroma + 0.02;
    x += Math.cos(hue) * chroma * heavy;
    y += Math.sin(hue) * chroma * heavy;
    saturation += chroma * heavy;
    weight += heavy;
  }
  if (weight === 0) return null;
  const degrees = (Math.atan2(y, x) * 180) / Math.PI;
  return {
    hue: Math.round((degrees + 360) % 360),
    saturation: Math.round(
      Math.min(SATURATION.max, Math.max(SATURATION.min, (saturation / weight) * 100)),
    ),
  };
}

/** Matiz em radianos e o quanto o ponto tem de cor (0 a 1). */
function hueOf(red: number, green: number, blue: number): readonly [number, number] {
  const max = Math.max(red, green, blue);
  const chroma = max - Math.min(red, green, blue);
  if (chroma === 0) return [0, 0];
  const sixth =
    max === red
      ? (green - blue) / chroma
      : max === green
        ? (blue - red) / chroma + 2
        : (red - green) / chroma + 4;
  return [(sixth * Math.PI) / 3, chroma / 255];
}

/**
 * Lê a cor da foto. `null` quando não dá: sem foto, endereço vencido, ou um servidor que não deixa
 * a página ler os pontos (CORS). Quem chama já tem a cor do cadastro na tela.
 */
export function photoTint(
  url: string | null | undefined,
  document: Document,
): Promise<Tint | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = document.createElement('img');
    image.crossOrigin = 'anonymous';
    image.onerror = () => resolve(null);
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = SAMPLE_PX;
        canvas.height = SAMPLE_PX;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context?.drawImage(image, 0, 0, SAMPLE_PX, SAMPLE_PX);
        const read = context?.getImageData(0, 0, SAMPLE_PX, SAMPLE_PX);
        resolve(read ? tintOf(read.data) : null);
      } catch {
        resolve(null);
      }
    };
    image.src = url;
  });
}
