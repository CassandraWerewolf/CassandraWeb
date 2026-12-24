// Logging in and out, and who is logged in (src/api/auth.ts).
import { LoginRequest, Me } from '../api/auth.ts';
import { apiCall, ApiError } from './http.ts';

/** Logs in; the API sets the login cookie. Throws ApiError: bad_credentials, blocked, throttled (retryAfter). */
export function login(request: LoginRequest): Promise<Me> {
  return apiCall('POST', 'login', LoginRequest.parse(request), Me);
}

/** Logs this browser out (fine when already logged out). */
export function logout(): Promise<void> {
  return apiCall('POST', 'logout', undefined, null);
}

/** Who is logged in, or null. Being blocked is announced (onLoginEnded) and answers null: the API logs you out. */
export async function me(): Promise<Me | null> {
  try {
    return await apiCall('GET', 'me', undefined, Me, { loggedOutIsAnswer: true });
  } catch (err) {
    // Blocked: apiCall has already announced it; the API has logged you out.
    if (err instanceof ApiError && err.status === 401 && (err.code === 'logged_out' || err.code === 'blocked')) return null;
    throw err;
  }
}
