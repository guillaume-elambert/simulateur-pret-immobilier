import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import fr from './fr.json';
import en from './en.json';

export function initI18n(lng: 'fr' | 'en' = navigator.language.startsWith('en') ? 'en' : 'fr') {
  return i18n
    .use(initReactI18next)
    .init({
      lng,
      fallbackLng: 'fr',
      resources: { fr: { translation: fr }, en: { translation: en } },
      interpolation: { escapeValue: false },
    });
}
export default i18n;
