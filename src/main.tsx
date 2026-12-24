import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { StandaloneAthleteHud } from './components/StandaloneAthleteHud.tsx';
import { isStandaloneHudWindow } from './utils/hudBroadcast.ts';
import { notifyPwaUpdateAvailable } from './utils/pwaUpdate.ts';
import './index.css';

// Register offline-capable service worker with opt-in reload prompt so labs can freeze versions mid-study
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    notifyPwaUpdateAvailable(updateSW);
  },
});

const standaloneHud = isStandaloneHudWindow();

createRoot(document.getElementById('root')!).render(
  standaloneHud ? <StandaloneAthleteHud /> : <App />
);
