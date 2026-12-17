import { createRoot } from 'react-dom/client';
import '@fontsource/geist/400.css';
import '@fontsource/geist/500.css';
import '@fontsource/geist/600.css';
import '@fontsource/geist/700.css';
import '@fontsource/geist/800.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/700.css';
import '@fontsource-variable/newsreader/opsz.css'; // optical sizing, like the design
import './styles.css';
import { App } from './App.tsx';
import { dragScroll } from './lib/dragscroll.ts';
import { keepDragsInside } from './lib/dragclick.ts';

dragScroll(); // mouse drag on wide tab bars (drag-x)
keepDragsInside(); // selecting text in a dialog and letting go outside it must not close it

createRoot(document.getElementById('root')!).render(<App />);

// Opens with no signal (public/sw.js). Not in the demo, which has no server, nor while developing.
if (import.meta.env.PROD && !import.meta.env.VITE_DEMO && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => {});
