/// <reference types="vite/client" />

/** config.json of this page, injected by vite.config.ts. */
declare const __APP_CONFIG__: {
  apiGatewayUrl: string;
  assistantUrl: string;
  mainWebUrl: string;
  timeZone: string;
  imageHosts: string[];
  testAccounts: import('./app/testAccounts').TestAccount[];
};
