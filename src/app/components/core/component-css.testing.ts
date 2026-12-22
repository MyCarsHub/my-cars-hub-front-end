/**
 * Test: the declarations that the CSS of the components on screen (`styles` / `styleUrl`) gives to
 * `el`, joined; '' when no rule reaches it. It proves the SELECTOR, which is where a scoped rule
 * goes wrong (outside `.ui-next`, inside the paper, on a sibling). jsdom lays nothing out, so what
 * the rule looks like is for a picture.
 *
 * The utilities are not here: `ui-next-css.spec.ts` reads those from the generated stylesheet.
 */
export function componentCss(el: Element): string {
  return Array.from(document.styleSheets)
    .flatMap((sheet) => Array.from(sheet.cssRules))
    .filter((rule): rule is CSSStyleRule => 'selectorText' in rule)
    .filter((rule) => el.matches(rule.selectorText))
    .map((rule) => rule.style.cssText)
    .join(' ');
}
