# Layouts

Single shell today: `<main>` (max-width 60rem) with a flex `<header>` (title + theme select + language select) and a `<footer role="note">` legal disclaimer.

## src/ui/App.tsx

```tsx
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

type Theme = 'auto' | 'light' | 'dark';

export function App() {
  const { t, i18n } = useTranslation();
  const [theme, setTheme] = useState<Theme>('auto');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = i18n.language;
  }, [theme, i18n.language]);
  return (
    <main>
      <header>
        <h1>{t('app.title')}</h1>
        <label>
          {t('theme.label')}{' '}
          <select value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
            {(['auto', 'light', 'dark'] as const).map((v) => (
              <option key={v} value={v}>
                {t(`theme.${v}`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('lang')}{' '}
          <select value={i18n.language} onChange={(e) => void i18n.changeLanguage(e.target.value)}>
            <option value="fr">FR</option>
            <option value="en">EN</option>
          </select>
        </label>
      </header>
      <p>{t('empty')}</p>
      <footer role="note">{t('disclaimer')}</footer>
    </main>
  );
}
```

## src/main.tsx

```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initI18n } from './i18n';
import { App } from './ui/App';
import './ui/styles.css';

void initI18n().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
```

## index.html

```html
<!doctype html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Simulateur d'achat immobilier</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```
