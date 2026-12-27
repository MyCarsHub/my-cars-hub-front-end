/**
 * A CHAVE DA PÁGINA DO MOTORISTA COM CARRO PRÓPRIO (`/motorista-dono`).
 *
 * `false`: a página só abre pelo endereço direto, com `noindex`, fora do sitemap e do `llms.txt` e
 * sem link em nenhuma outra. `true` liga tudo de uma vez: a rota fica indexável, os dados para o
 * Google ganham o preço, o link entra no rodapé das páginas de venda e, no build, o endereço entra
 * no sitemap, no `llms.txt` e no `llms-full.txt`, no lugar da linha que diz que o plano ainda não
 * está à venda (`scripts/generate-sitemap.mjs` lê esta linha).
 *
 * Troque para `true` só quando o plano do motorista estiver à venda.
 */
export const DRIVER_LANDING_OPEN = false as boolean;

export const DRIVER_LANDING_PATH = '/motorista-dono';
