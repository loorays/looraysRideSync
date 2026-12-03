import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { AppLogo } from './AppLogo';
import './LaunchSplash.css';

export function LaunchSplash() {
  const [visible, setVisible] = useState(() => Capacitor.getPlatform() === 'android');

  if (!visible) return null;
  return (
    <div className="launch-splash" onAnimationEnd={event => {
      if (event.target === event.currentTarget) setVisible(false);
    }}>
      <AppLogo className="launch-splash-mark" />
      <span className="launch-splash-name">looraysRideSync</span>
    </div>
  );
}
