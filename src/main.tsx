import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { setupServiceWorker } from './lib/sw';
import { consumeAuthRedirect } from './features/sync/auth';

// Vuelta desde Google (sincronización con Drive): se guarda el permiso y se limpia la dirección antes de mostrar la app.
consumeAuthRedirect();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

setupServiceWorker();
