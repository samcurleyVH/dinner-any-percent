import { Component, useEffect, type ReactNode } from 'react';
import type { AppStore } from '../store/appStore';
import { StoreContext } from './hooks';
import { SaveWarning } from './parts/Page';
import { href, useRoute, type Route } from './router';
import { EditorScreen } from './screens/EditorScreen';
import { HomeScreen } from './screens/HomeScreen';
import { PlanScreen } from './screens/PlanScreen';
import { RecipesScreen } from './screens/RecipesScreen';
import { RunScreen } from './screens/RunScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { StudioRoute } from './screens/StudioRoute';
import './styles.css';

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return <HomeScreen />;
    case 'plan':
      return <PlanScreen key={route.id} id={route.id} />;
    case 'run':
      return <RunScreen key={route.id} id={route.id} />;
    case 'studio':
      return <StudioRoute key={route.id} runId={route.id} />;
    case 'recipes':
      return <RecipesScreen />;
    case 'edit':
      return <EditorScreen key={route.id} id={route.id} />;
    case 'settings':
      return <SettingsScreen />;
  }
}

/** The clock lives in storage, so after a crash the way back is always a reload. */
class CrashScreen extends Component<{ children: ReactNode }, { crashed: boolean }> {
  override state = { crashed: false };
  static getDerivedStateFromError() {
    return { crashed: true };
  }
  override render() {
    if (!this.state.crashed) return this.props.children;
    return (
      <div className="page">
        <h1>Something broke on this screen</h1>
        <p className="lead">Your runs are saved, and a run in progress is still on the clock.</p>
        <div className="actions">
          <button type="button" className="btn primary" onClick={() => location.reload()}>
            Reload
          </button>
          <a className="btn" href={href({ name: 'home' })} onClick={() => this.setState({ crashed: false })}>
            Back to the start
          </a>
        </div>
      </div>
    );
  }
}

function Routed() {
  const route = useRoute();
  const place = href(route);
  useEffect(() => {
    window.scrollTo(0, 0); // Returns a promise in newer Chrome, which must not become the cleanup.
  }, [place]);
  return <Screen route={route} />;
}

export function App({ store }: { store: AppStore }) {
  return (
    <StoreContext value={store}>
      <CrashScreen>
        <Routed />
        <SaveWarning />
      </CrashScreen>
    </StoreContext>
  );
}
