import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { href, useRoute } from './router';
import { Home } from './pages/Home';
import { Editor } from './pages/Editor';
import { Results } from './pages/Results';
const StorageWizard = lazy(() =>
  import('./pages/storage/StorageWizard').then((m) => ({ default: m.StorageWizard })),
);
import { Trash } from './pages/Trash';
import { Compare } from './pages/Compare';
// Loaded on demand with the compression library it needs (bundle budget, ADR-014).
const Shared = lazy(() => import('./pages/Shared').then((m) => ({ default: m.Shared })));
import { Icon } from './kit';
import { connection, useOffline, useStoreGate } from './store';
import { StoreGateNotice } from './StoreGate';
import { usePendingPairing } from './pairingEntry';
import { PairingDialog } from './PairingDialog';

type Theme = 'auto' | 'light' | 'dark';

export function App() {
  const { t, i18n } = useTranslation();
  const route = useRoute();
  const pairing = usePendingPairing();
  const offline = useOffline();
  const gate = useStoreGate();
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
        <nav aria-label={t('nav.label')}>
          <a
            href={href.home()}
            aria-current={
              ['home', 'editor', 'results', 'compare', 'shared'].includes(route.name) ? 'page' : undefined
            }
          >
            {t('nav.home')}
          </a>
          <a href={href.trash()} aria-current={route.name === 'trash' ? 'page' : undefined}>
            {t('nav.trash')}
          </a>
          <a href={href.storage()} aria-current={route.name === 'storage' ? 'page' : undefined}>
            {t('nav.storage')}
          </a>
        </nav>
        <span className={`pill-status${offline ? ' offline' : ''}`} role="status">
          <Icon name={offline ? 'alert' : 'database'} size={14} />
          {connection
            ? t(offline ? 'storageChipOffline' : 'storageChipHosted', { host: new URL(connection.url).host })
            : t('storageChip')}
        </span>
        <label className="topbar-select">
          <Icon name="sun" />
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
        <label className="topbar-select">
          <Icon name="globe" />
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
        {route.name === 'storage' ? (
          // Always reachable: it is the way out of a store that cannot be used (switch, reconnect, prepare again).
          <Suspense fallback={null}>
            <StorageWizard />
          </Suspense>
        ) : gate.phase === 'checking' ? (
          <p role="status" className="muted">
            {t('gate.checking')}
          </p>
        ) : gate.phase === 'closed' ? (
          <StoreGateNotice status={gate.status} upgradeProblem={gate.upgradeProblem} />
        ) : (
          <>
            {route.name === 'home' && <Home />}
            {route.name === 'editor' && <Editor id={route.id} />}
            {route.name === 'results' && <Results id={route.id} />}
            {route.name === 'trash' && <Trash />}
            {route.name === 'compare' && <Compare ids={route.ids} />}
            {route.name === 'shared' && (
              <Suspense fallback={null}>
                <Shared payload={route.payload} />
              </Suspense>
            )}
          </>
        )}
      </main>
      {pairing && <PairingDialog key={pairing} payload={pairing} />}
      <footer role="note">{t('disclaimer')}</footer>
    </div>
  );
}
