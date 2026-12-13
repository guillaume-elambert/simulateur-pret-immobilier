import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initI18n } from './i18n';
import { App } from './ui/App';
import { startPairingCapture } from './ui/pairingEntry';
import './ui/tokens.css';
import './ui/styles.css';

// A pairing link is read, and wiped from the address, before anything is drawn (ADR-011).
startPairingCapture();

void initI18n().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
