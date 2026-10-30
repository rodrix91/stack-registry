export const languages = { en: 'English', es: 'Español' } as const;
export const ui = {
  en: { 'nav.directory': 'Directory', 'nav.stacks': 'Stacks', 'nav.finder': 'Stack finder', 'nav.newsletter': 'Newsletter', 'nav.makers': 'For makers', 'cta.submit': 'Submit a tool' },
  es: { 'nav.directory': 'Directorio', 'nav.stacks': 'Stacks', 'nav.finder': 'Buscador', 'nav.newsletter': 'Newsletter', 'nav.makers': 'Para creadores', 'cta.submit': 'Enviar herramienta' },
} as const;
export type Lang = keyof typeof ui;
export const t = (lang: Lang) => (k: keyof (typeof ui)['en']) => ui[lang][k] ?? ui.en[k];
