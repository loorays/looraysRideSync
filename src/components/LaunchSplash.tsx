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
      <div className="launch-splash-name" aria-label="looraysRideSync · 骑步">
        <span aria-hidden="true" className="launch-name-en">looraysRideSync</span>
        <span aria-hidden="true" className="launch-name-zh" lang="zh-CN">骑步</span>
      </div>
    </div>
  );
}
