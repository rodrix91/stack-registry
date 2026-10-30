import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { SITE } from './src/config.ts';
export default defineConfig({
  site: SITE.url,
  trailingSlash: 'always',
  integrations: [sitemap({ filter: (page) => !page.includes('/es/') })],
  i18n: { defaultLocale: 'en', locales: ['en', 'es'], routing: { prefixDefaultLocale: false } },
  build: { inlineStylesheets: 'always' },
});
