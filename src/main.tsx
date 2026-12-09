import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { isFirestoreInternalAssertionError, recoverFromFirestoreAssertion } from './lib/firebase';

// Recover cleanly if Firestore SDK encounters an internal state assertion on an active stream
if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    if (isFirestoreInternalAssertionError(event.error || event.message)) {
      event.preventDefault();
      void recoverFromFirestoreAssertion();
    }
  });
  window.addEventListener('unhandledrejection', (event) => {
    if (isFirestoreInternalAssertionError(event.reason)) {
      event.preventDefault();
      void recoverFromFirestoreAssertion();
    }
  });
}

// Tier-1 Google Maps Platform quota & auth failure listeners (module root)
(window as unknown as {gm_authFailure?: () => void}).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};
const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

// Keep PWA Service Worker enabled in production builds, and purge any stale SW caches in Vite dev mode
if ('serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((reg) => reg.unregister())))
      .then(() =>
        typeof caches !== 'undefined'
          ? caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
          : undefined,
      )
      .then(() => {
        if (hadController && !sessionStorage.getItem('sj_dev_sw_reset')) {
          sessionStorage.setItem('sj_dev_sw_reset', '1');
          window.location.reload();
        }
      })
      .catch(() => undefined);
  } else {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => reg.update().catch(() => undefined))
        .catch(() => undefined);
    });
  }
}

createRoot(document.getElementById('root')!).render(<App />);
