import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/sora/600.css';
import '@fontsource/sora/700.css';
import '@fontsource/figtree/400.css';
import '@fontsource/figtree/600.css';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
