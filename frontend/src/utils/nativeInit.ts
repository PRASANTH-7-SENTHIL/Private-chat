import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { wsService } from '../services/websocket';
import { useAuthStore } from '../store/authStore';

export async function initNativeApp(): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    return;
  }

  try {
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: '#0A1F44' });
  } catch {
    // ignore if unavailable
  }

  try {
    await SplashScreen.hide();
  } catch {
    // ignore
  }

  // Android hardware back button: navigate back inside app before exiting
  App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack && window.location.pathname !== '/dashboard' && window.location.pathname !== '/login') {
      window.history.back();
    } else {
      App.exitApp();
    }
  });

  // Reconnect WebSocket and sync missed messages when returning from background
  App.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) return;
    if (useAuthStore.getState().isAuthenticated) {
      wsService.connect();
      wsService.send({ type: 'conversation.sync', payload: {} });
    }
  });

  // Immediately reconnect when Android switches between Wi-Fi / mobile data
  window.addEventListener('online', () => {
    if (useAuthStore.getState().isAuthenticated) {
      wsService.connect();
      wsService.send({ type: 'conversation.sync', payload: {} });
    }
  });
}
