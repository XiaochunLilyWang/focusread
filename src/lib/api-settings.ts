'use client';

/**
 * The visitor's own API settings. Kept in this browser's localStorage only and
 * sent with each AI request; the server uses them for that request and does not
 * store them.
 */
export interface ApiSettings {
  apiKey: string;
  baseURL: string;
  model: string;
}

const STORAGE_KEY = 'focusread-api-settings';
export const NEED_KEY_EVENT = 'focusread:need-api-key';
export const SETTINGS_CHANGED_EVENT = 'focusread:api-settings-changed';

export function loadApiSettings(): ApiSettings {
  if (typeof window === 'undefined') return { apiKey: '', baseURL: '', model: '' };
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return { apiKey: raw.apiKey || '', baseURL: raw.baseURL || '', model: raw.model || '' };
  } catch {
    return { apiKey: '', baseURL: '', model: '' };
  }
}

export function saveApiSettings(s: ApiSettings) {
  const clean = { apiKey: s.apiKey.trim(), baseURL: s.baseURL.trim(), model: s.model.trim() };
  if (clean.apiKey) localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
  else localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event(SETTINGS_CHANGED_EVENT));
}

/** fetch() for AI routes: adds the visitor's key and opens settings if it is missing or rejected. */
export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const s = loadApiSettings();
  const headers = new Headers(init.headers);
  if (s.apiKey) {
    headers.set('x-focusread-api-key', s.apiKey);
    if (s.baseURL) headers.set('x-focusread-base-url', s.baseURL);
    if (s.model) headers.set('x-focusread-model', s.model);
  }
  const res = await fetch(input, { ...init, headers });
  if (res.status === 401) {
    const data = await res.clone().json().catch(() => ({}));
    window.dispatchEvent(new CustomEvent(NEED_KEY_EVENT, { detail: data.error || 'An API key is needed.' }));
  }
  return res;
}
