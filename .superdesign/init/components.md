# Components

No shared UI primitive library yet (M1 skeleton). Plain HTML elements, vanilla CSS, React 19 + Vite, i18next. Primitives (Button, Field, Dialog, Combobox) are to be designed.

## src/ui/App.tsx (only component)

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
