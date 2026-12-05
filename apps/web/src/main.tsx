import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { applyThemeChoice, loadThemeChoice } from './frame/theme-choice.js';
import './fonts.css';
import './theme.css';
import './styles.css';

applyThemeChoice(loadThemeChoice());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
