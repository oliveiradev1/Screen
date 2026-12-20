export type Lang = 'pt' | 'en'

const dict = {
  pt: {
    install: 'Baixar o app',
    installHint:
      'No menu do navegador: Instalar app. No iPhone: Compartilhar, Adicionar à Tela de Início.',
    news: 'Novidades',
  },
  en: {
    install: 'Get the app',
    installHint:
      'In the browser menu: Install app. On iPhone: Share, Add to Home Screen.',
    news: 'What is new',
  },
} as const

export type I18nKey = keyof (typeof dict)['pt']
export function t(lang: Lang, key: I18nKey): string {
  return dict[lang][key]
}
export function initialLang(): Lang {
  const saved = localStorage.getItem('screen:lang')
  if (saved === 'en' || saved === 'pt') return saved
  return navigator.language.toLowerCase().startsWith('pt') ? 'pt' : 'en'
}

export function currentLang(): Lang {
  return initialLang()
}
export function L(pt: string, en: string): string {
  return currentLang() === 'pt' ? pt : en
}
