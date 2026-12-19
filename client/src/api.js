/**
 * Thin fetch wrapper around the IssueFlow API.
 *
 * Every response is expected to look like:
 *   { success: boolean, message?: string, data?: object, errors?: [{field,message}] }
 *
 * This module normalises that into either a resolved `data` payload or a
 * thrown `ApiError` carrying the server's message plus per-field errors,
 * so pages can render one error string without repeating try/catch logic.
 */

const BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

const TOKEN_KEY = 'issueflow.token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

/** Error type carrying everything the UI needs to show a useful message. */
export class ApiError extends Error {
  constructor(message, status = 0, errors = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
  }

  /** First validation message for a specific form field, if any. */
  fieldError(field) {
    const match = this.errors.find((e) => e.field === field);
    return match ? match.message : '';
  }
}

/**
 * @param {string} path - Path beginning with `/api`, e.g. `/api/projects`.
 * @param {object} [options]
 * @param {string} [options.method] - Defaults to GET.
 * @param {object} [options.body] - JSON-serialised request body.
 * @param {object} [options.query] - Query string parameters (undefined skipped).
 * @returns {Promise<any>} the response's `data` payload.
 */
export async function api(path, { method = 'GET', body, query } = {}) {
  const url = new URL(BASE_URL + path, window.location.origin);

  if (query) {
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, value);
      }
    });
  }

  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(url.toString(), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Could not reach the server. Is the API running?', 0);
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    // An expired token means the session is over: drop it so the router
    // sends the user back to the login screen instead of looping on 401s.
    if (response.status === 401) setToken(null);

    throw new ApiError(
      payload?.message || `Request failed (${response.status})`,
      response.status,
      payload?.errors || []
    );
  }

  return payload?.data;
}

export const get = (path, query) => api(path, { query });
export const post = (path, body) => api(path, { method: 'POST', body });
export const patch = (path, body) => api(path, { method: 'PATCH', body });
export const del = (path) => api(path, { method: 'DELETE' });
