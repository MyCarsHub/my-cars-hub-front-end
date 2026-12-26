/**
 * Single source of truth for the prices the public pages ADVERTISE.
 *
 * One list feeds the cards (`sections/landing-pricing.ts`) and the JSON-LD offers
 * (`landing-structured-data.ts`), so they cannot drift — a price that disagrees with the
 * page is a Google structured-data violation, not just a cosmetic bug.
 *
 * These are NOT derived from the API on purpose: `GET /v1/billing/plans` requires
 * authentication and these pages are public.
 *
 * <h4>Fonte de verdade</h4>
 * A tabela `plans` (migration `V59__plans_starter_pro_restructure.sql`). Cada
 * valor abaixo cita as linhas da V59 de onde saiu — o INSERT que semeia a
 * linha, o UPDATE que a faz convergir e a linha correspondente da tabela de
 * preço esperado no bloco de guarda (V59:487-513, tabela em V59:494-500), que
 * derruba o BOOT do backend se o banco divergir.
 *
 * <h4>Anual é um PREÇO, não um desconto</h4>
 * Os totais anuais são valores TABELADOS, não `mensal × 12 × fator`. A V59 fixa
 * ENTERPRISE anual em 2990,00 enquanto `299 × 12 × 0,85` daria 3049,80 — foi
 * exatamente essa fórmula que fazia a landing anunciar um total que a `plans`
 * não pratica. Nenhum total anual daqui pode voltar a ser calculado.
 */
export const PLAN_PRICES = {
  /** Free trial, no card. Só o TRIAL concede dias (V59:348-349; pagos zerados em V59:351-352). */
  trialDays: 14,
  /** TRIAL: 0,00 (V59:168-169, UPDATE V59:303-310, guarda V59:494). */
  trialMonthly: 0,
  /** STARTER mensal: 79,90 (V59:171-172, UPDATE V59:240-247, guarda V59:495). */
  starterMonthly: 79.9,
  /** STARTER anual TOTAL: 799,00 (V59:173-174, UPDATE V59:249-256, guarda V59:496). */
  starterYearlyTotal: 799,
  /** PRO mensal: 149,90 (V129; 159,90 na V127; 79,90 antes da V59 (V59:176-177, UPDATE V59:260-267, guarda V59:497). */
  proMonthly: 149.9,
  /** PRO anual TOTAL: 1499,00 (V129; 1599,00 na V127; 795,80 antes da V59 (V59:178-179, UPDATE V59:270-277, guarda V59:498). */
  proYearlyTotal: 1499,
  /** ENTERPRISE mensal: 299,00, inalterado pela V59 (V59:181-182, UPDATE V59:291-298, guarda V59:499). */
  enterpriseMonthly: 299,
  /** ENTERPRISE anual TOTAL: 2990,00 — era 3049,80 antes da V59 (V59:183-184, UPDATE V59:280-287, guarda V59:500). */
  enterpriseYearlyTotal: 2990,
  /** SCALE mensal: 299,00 (V127, decisão do dono 2026-10-29). */
  scaleMonthly: 299,
  /** SCALE anual TOTAL: 2990,00 (V127; 10x o mensal). */
  scaleYearlyTotal: 2990,
} as const;

/**
 * Preço de UMA busca de multas por veículo, em centavos: soma das fontes ligadas mais a margem.
 *
 * Cópia da semente de `fine_lookup_pricing` / `fine_lookup_pricing_sources` (V210), pelo mesmo
 * motivo dos preços de plano: só há leitura com login (`FineLookupUsageDto.manualUnitPriceCents`).
 * O admin da plataforma pode mudar esse preço sem deploy; quando mudar, esta linha muda junto.
 */
export const FINE_LOOKUP_PRICE_CENTS = 536;

/**
 * O plano do motorista com carro próprio, para as páginas públicas e os Termos.
 *
 * Mesma fonte da página "Plano" do motorista: a linha `DRIVER_MONTHLY_STRIPE` da tabela `plans`
 * (V220) e os dias de teste de `app.driver-plan.trial-days`. Lá o servidor responde em
 * `GET /v1/driver/plan`, que exige login; aqui é a cópia, pelo mesmo motivo dos preços acima.
 * Este plano não aceita cupom. `freeHistoryMonths` são os meses ANTES do atual que quem não tem o
 * plano vê (`app.driver-plan.free-history-months`).
 */
export const DRIVER_PLAN = { monthlyCents: 2490, trialDays: 7, freeHistoryMonths: 3 } as const;

/**
 * Cupom da primeira assinatura: vale no primeiro mês dos planos mensais. O código é criado no
 * painel de cupons do admin; a página só o anuncia.
 */
export const FIRST_SUBSCRIPTION_COUPON = { code: 'BEMVINDO50', percentOff: 50 } as const;
