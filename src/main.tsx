import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';

function dismissBootScreen() {
  const win = window as Window & {
    __NETPROTO_BOOT_DONE__?: boolean;
    __NETPROTO_BOOT_TIMER__?: number;
  };
  win.__NETPROTO_BOOT_DONE__ = true;
  if (typeof win.__NETPROTO_BOOT_TIMER__ === 'number') {
    window.clearTimeout(win.__NETPROTO_BOOT_TIMER__);
  }

  const el = document.getElementById('boot-screen');
  if (!el) return;

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (prefersReduced) {
    el.remove();
    return;
  }

  el.classList.add('boot-hide');
  el.setAttribute('aria-hidden', 'true');
  window.setTimeout(() => {
    el.remove();
  }, 210);
}

const rootEl = document.getElementById('root')!;
createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// Dismiss loading screen immediately once React has been scheduled to mount
requestAnimationFrame(dismissBootScreen);
