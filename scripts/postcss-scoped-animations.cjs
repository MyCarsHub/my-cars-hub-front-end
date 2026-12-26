/**
 * PostCSS plugin, loaded by `.postcssrc.json`: keeps component animations alive in the
 * minified build.
 *
 * Angular prefixes the `@keyframes` of a component with the component id, and each use of
 * them. It finds a use by the space or the `;` in front of `animation` (`_scopeAnimationRule`
 * in `@angular/compiler`). At the start of a rule inside an at-rule the minifier leaves a
 * `{` there instead, the use keeps the old name, and the animation never plays:
 *
 *     @media (min-width:640px){.panel{animation:pop 1s}}
 *
 * An `animation-name: none` in front gives Angular the `;` it looks for. It changes nothing
 * on screen, because the declaration right after it sets the name again.
 *
 * `scripts/assert-animations.mjs` proves the result on the built CSS. If Angular fixes the
 * expression, remove this file and its line in `.postcssrc.json`: that check stays green.
 */
const plugin = () => ({
  postcssPlugin: 'scoped-animations',
  OnceExit(root, { Declaration }) {
    const keyframes = [];
    root.walkAtRules(/keyframes$/i, (rule) => {
      keyframes.push(rule.params);
    });
    if (keyframes.length === 0) return;

    root.walkDecls(/^animation(-name)?$/i, (decl) => {
      const nested = decl.parent.parent && decl.parent.parent.type !== 'root';
      const local = decl.value.split(/[\s,]+/).some((word) => keyframes.includes(word));
      if (nested && local) decl.before(new Declaration({ prop: 'animation-name', value: 'none' }));
    });
  },
});
plugin.postcss = true;

module.exports = plugin;
