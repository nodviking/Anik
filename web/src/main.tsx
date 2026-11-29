import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter-tight/500.css';
import '@fontsource/inter-tight/600.css';
import '@fontsource/inter-tight/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import '@fontsource/noto-sans-devanagari/400.css';
import '@fontsource/noto-sans-devanagari/600.css';
import './styles/tokens.css';
import './styles/app.css';
import './styles/v6.css';
import './styles/print.css';
import App from './App';
import { applyAccent, storedAccent } from './design/accent';

// The theme comes from styles/tokens.css; only an accent saved from the accent lab overrides it.
{ const a = storedAccent(); if (a) applyAccent(a); }

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
