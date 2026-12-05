import { HumanApiClient } from './human-api';

/** Mobile client. Functions URL comes from EXPO_PUBLIC_FUNCTIONS_URL; no service keys ship in the bundle. */
export function humanApiFromEnv(getToken: () => Promise<string>): HumanApiClient {
  const base = process.env.EXPO_PUBLIC_FUNCTIONS_URL;
  if (!base) throw new Error('EXPO_PUBLIC_FUNCTIONS_URL is not set');
  return new HumanApiClient(base, getToken);
}
