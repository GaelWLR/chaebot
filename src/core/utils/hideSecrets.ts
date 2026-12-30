import { HttpStatusCodeError } from '@twurple/api-call';

const SECRETS = /((?:access_token|client_secret|device_code|refresh_token)=)[^&\s]+/g;

/**
 * Copy a Twitch error without its request, which holds the client secret and the tokens
 */
export function hideSecrets(error: unknown): Error {
  if (error instanceof HttpStatusCodeError) {
    return new Error(`Twitch answered ${error.statusCode}: ${readMessage(error.body)}`);
  }

  return new Error((error instanceof Error ? error.message : String(error)).replace(SECRETS, '$1***'));
}

function readMessage(body: string): string {
  try {
    return String(JSON.parse(body).message);
  } catch {
    return 'no details';
  }
}
