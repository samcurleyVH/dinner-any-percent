import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import './ui/styles.css';

// Asks Chrome not to clear footage when the disk gets tight.
void navigator.storage?.persist?.();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
