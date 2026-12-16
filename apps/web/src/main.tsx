import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { applyThemeChoice } from './frame/theme-choice.js';
import { installReloadOnce } from './lib/reload-once.js';
import './fonts.css';
import './theme.css';
import './styles.css';

// 021 (owner, 2026-12-05): no colour switch; the site follows the device. A choice saved by the old
// switch is cleared so nobody is left stuck in one scheme.
applyThemeChoice('system');

// 036 (ADR-0039): a tab left open across a deploy reloads once when a page's chunk is gone.
installReloadOnce();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
