// Capacitor configuration for packaging KarNetra as an Android / iOS native app
// See docs/MOBILE_APP_BUILD.md for APK build steps.
const config = {
  appId: 'in.karnetra.app',
  appName: 'KarNetra',
  webDir: 'dist',
  server: {
    androidScheme: 'http',
    cleartext: true,
  },
};

export default config;
