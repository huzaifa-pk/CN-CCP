import { createClient } from '@neon/neon-js';

const dataApiUrl = import.meta.env.VITE_NEON_DATA_API_URL as string | undefined;
const authUrl = import.meta.env.VITE_NEON_AUTH_URL as string | undefined;

export const isNeonConfigured = Boolean(
  dataApiUrl && authUrl && dataApiUrl.startsWith('http') && authUrl.startsWith('http')
);

export const neonClient = isNeonConfigured
  ? createClient({
      auth: {
        url: authUrl!,
        allowAnonymous: true,
      },
      dataApi: {
        url: dataApiUrl!,
      },
    })
  : null;
