// @ts-check
// Expressive Code options live here (not in astro.config.mjs) so the <Code> component
// used by the author's guide can load them too.
import { defineEcConfig } from 'astro-expressive-code';

export default defineEcConfig({
  themes: ['vitesse-dark', 'vitesse-light'],
  themeCssSelector: (theme) => (theme.type === 'dark' ? '[data-theme="dark"]' : '[data-theme="light"]'),
  useDarkModeMediaQuery: false,
  defaultProps: { wrap: false },
  styleOverrides: {
    borderRadius: '12px',
    codeFontFamily: "'JetBrains Mono', ui-monospace, Consolas, monospace",
    codeFontSize: '0.86rem',
    codeLineHeight: '1.65',
    uiFontFamily: "'IBM Plex Sans', system-ui, sans-serif",
    borderColor: 'var(--line)',
    frames: {
      shadowColor: 'transparent',
      editorActiveTabIndicatorTopColor: 'var(--accent)',
      terminalTitlebarBackground: 'var(--soft)',
      editorTabBarBackground: 'var(--soft)',
      frameBoxShadowCssValue: 'none',
    },
  },
});
