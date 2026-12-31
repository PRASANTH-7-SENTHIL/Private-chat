import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.privatechat.app',
  appName: 'Private Chat',
  webDir: 'dist',
  server: {
    // Use https://localhost inside Android WebView so Web Crypto & IndexedDB work securely
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0A1F44',
      overlaysWebView: false,
    },
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: '#0A1F44',
      showSpinner: false,
      androidScaleType: 'CENTER_CROP',
    },
    Keyboard: {
      resize: 'body',
      style: 'DARK',
    },
  },
};

export default config;
