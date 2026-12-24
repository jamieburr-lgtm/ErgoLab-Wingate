import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { StandaloneAthleteHud } from './components/StandaloneAthleteHud.tsx';
import { isStandaloneHudWindow } from './utils/hudBroadcast.ts';
import { notifyPwaUpdateAvailable } from './utils/pwaUpdate.ts';
import './index.css';

// Register offline-capable service worker; auto-updates when idle unless paused for an active study
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    notifyPwaUpdateAvailable(updateSW);
  },
  onRegisterError() {
    // Embedded iframes or strict privacy modes can block service workers; run cleanly without SW
  },
});

const standaloneHud = isStandaloneHudWindow();

createRoot(document.getElementById('root')!).render(
  standaloneHud ? <StandaloneAthleteHud /> : <App />
);
