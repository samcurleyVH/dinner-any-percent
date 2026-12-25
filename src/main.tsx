import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/jost/600.css';
import '@fontsource/jost/700.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppStore } from './store/appStore';
import { indexedDbBackend } from './store/indexedDb';
import { App } from './ui/App';

const root = createRoot(document.getElementById('root')!);

try {
  const store = new AppStore(await indexedDbBackend());
  await store.load();
  root.render(
    <StrictMode>
      <App store={store} />
    </StrictMode>,
  );
  // Chrome decides this without asking. Settings shows the answer.
  void navigator.storage?.persist?.();
} catch (error) {
  console.error(error);
  root.render(
    <main style={{ font: '18px/1.5 system-ui', color: '#fff', padding: 32, maxWidth: 560 }}>
      <h1>Chrome won’t open the app’s storage</h1>
      <p>
        Without it, runs can’t be saved. Check that this isn’t a guest or private window and that the disk isn’t full,
        then reload.
      </p>
      <button type="button" onClick={() => location.reload()}>
        Reload
      </button>
    </main>,
  );
}
