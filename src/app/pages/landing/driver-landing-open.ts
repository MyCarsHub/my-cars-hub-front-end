/**
 * A CHAVE DA PÁGINA DO MOTORISTA COM CARRO PRÓPRIO (`/motorista-dono`).
 *
 * `false`: a página só abre pelo endereço direto, com `noindex`, fora do sitemap e do `llms.txt` e
 * sem link em nenhuma outra. `true` liga tudo de uma vez: `data.seo` na rota (indexável, com
 * canônico), o link no rodapé das páginas públicas e, no build, a entrada no sitemap e no
 * `llms.txt` (`scripts/generate-sitemap.mjs` lê esta linha).
 *
 * Troque para `true` só quando o plano do motorista estiver à venda.
 */
export const DRIVER_LANDING_OPEN = false as boolean;

export const DRIVER_LANDING_PATH = '/motorista-dono';
