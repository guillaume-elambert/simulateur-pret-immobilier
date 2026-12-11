import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { href, useRoute } from './router';
import { Home } from './pages/Home';
import { Editor } from './pages/Editor';
import { Results } from './pages/Results';
import { StorageWizard } from './pages/StorageWizard';
import { Trash } from './pages/Trash';
import { Compare } from './pages/Compare';

type Theme = 'auto' | 'light' | 'dark';

export function App() {
  const { t, i18n } = useTranslation();
  const route = useRoute();
  const [theme, setTheme] = useState<Theme>('auto');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = i18n.language;
  }, [theme, i18n.language]);
  return (
    <div className="shell">
      <header className="topbar">
        <a className="brand" href={href.home()}>
          {t('app.title')}
        </a>
        <nav aria-label="Navigation">
          <a href={href.home()}>{t('nav.home')}</a>
          <a href={href.trash()}>{t('nav.trash')}</a>
          <a href={href.storage()}>{t('nav.storage')}</a>
        </nav>
        <span className="chip">{t('storageChip')}</span>
        <label>
          <span className="sr-only">{t('theme.label')}</span>
          <select
            value={theme}
            onChange={(e) => setTheme(e.target.value as Theme)}
            aria-label={t('theme.label')}
          >
            {(['auto', 'light', 'dark'] as const).map((v) => (
              <option key={v} value={v}>
                {t(`theme.${v}`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <select
            value={i18n.resolvedLanguage}
            onChange={(e) => void i18n.changeLanguage(e.target.value)}
            aria-label={t('lang')}
          >
            <option value="fr">FR</option>
            <option value="en">EN</option>
          </select>
        </label>
      </header>
      <main>
        {route.name === 'home' && <Home />}
        {route.name === 'editor' && <Editor id={route.id} />}
        {route.name === 'results' && <Results id={route.id} />}
        {route.name === 'storage' && <StorageWizard />}
        {route.name === 'trash' && <Trash />}
        {route.name === 'compare' && <Compare ids={route.ids} />}
      </main>
      <footer role="note">{t('disclaimer')}</footer>
    </div>
  );
}
