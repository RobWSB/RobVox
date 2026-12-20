import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.rwsb.robvox',
  appName: 'RobVox',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
