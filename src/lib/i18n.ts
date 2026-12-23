export type Lang = 'pt' | 'en'

const dict = {
  pt: {
    install: 'Baixar o app',
    installHint:
      'O app é só para Windows. No celular e em outros sistemas, o Screen funciona direto pelo site.',
    news: 'Novidades',
  },
  en: {
    install: 'Get the app',
    installHint:
      'The app is Windows only. On phones and other systems, Screen works right in the browser.',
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
