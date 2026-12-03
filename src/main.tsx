import {createRoot} from 'react-dom/client';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import App from './App.tsx';
import {LaunchSplash} from './components/LaunchSplash';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
    <LaunchSplash />
  </ErrorBoundary>
);
