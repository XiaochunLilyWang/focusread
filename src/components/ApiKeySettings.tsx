'use client';

import { useEffect, useState } from 'react';
import { ApiSettings, NEED_KEY_EVENT, SETTINGS_CHANGED_EVENT, loadApiSettings, saveApiSettings } from '@/lib/api-settings';

/**
 * "API key" button + dialog, shown on every page. Visitors bring their own key;
 * it stays in this browser and is sent only with FocusRead's AI requests.
 */
export default function ApiKeySettings() {
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState<ApiSettings>({ apiKey: '', baseURL: '', model: '' });
  const [hasKey, setHasKey] = useState(false);
  const [serverHasKey, setServerHasKey] = useState<boolean | null>(null);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    const sync = () => setHasKey(Boolean(loadApiSettings().apiKey));
    sync();
    fetch('/api/config')
      .then(r => r.json())
      .then(d => {
        setServerHasKey(Boolean(d.serverHasKey));
        if (!d.serverHasKey && !loadApiSettings().apiKey) {
          setNotice('FocusRead does not come with an API key. Add your own to start reading.');
          setForm(loadApiSettings());
          setOpen(true);
        }
      })
      .catch(() => setServerHasKey(null));
    const onNeed = (e: Event) => {
      setNotice((e as CustomEvent<string>).detail || 'An API key is needed.');
      setForm(loadApiSettings());
      setOpen(true);
    };
    window.addEventListener(NEED_KEY_EVENT, onNeed);
    window.addEventListener(SETTINGS_CHANGED_EVENT, sync);
    return () => {
      window.removeEventListener(NEED_KEY_EVENT, onNeed);
      window.removeEventListener(SETTINGS_CHANGED_EVENT, sync);
    };
  }, []);

  const openDialog = () => {
    setNotice('');
    setForm(loadApiSettings());
    setShowKey(false);
    setOpen(true);
  };

  const save = () => {
    saveApiSettings(form);
    setOpen(false);
  };

  const clear = () => {
    const empty = { apiKey: '', baseURL: '', model: '' };
    saveApiSettings(empty);
    setForm(empty);
  };

  const ready = hasKey || serverHasKey;
  const field = 'w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary';

  return (
    <>
      <button
        onClick={openDialog}
        data-testid="api-key-button"
        className="fixed bottom-4 left-4 z-40 flex items-center gap-2 rounded-full border border-border bg-surface/95 px-3 py-1.5 text-xs font-medium text-muted shadow-sm backdrop-blur hover:text-foreground"
      >
        <span className={`h-2 w-2 rounded-full ${ready ? 'bg-success' : 'bg-accent'}`} />
        {hasKey ? 'Your API key' : serverHasKey ? 'API key' : 'Add API key'}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="api-key-title"
            data-testid="api-key-dialog"
            className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl"
            onClick={e => e.stopPropagation()}
          >
            <h2 id="api-key-title" className="text-lg font-semibold mb-1">Your API key</h2>
            {notice && <p className="mb-3 rounded-xl bg-warning-light px-3 py-2 text-sm text-foreground">{notice}</p>}
            <p className="text-sm text-muted mb-4">
              Use a key from OpenAI or any OpenAI-compatible provider. It is saved only in this browser and sent with
              FocusRead&apos;s AI requests to your provider. The server does not store it.
            </p>

            <label className="block text-xs font-semibold text-muted mb-1" htmlFor="api-key">API key</label>
            <div className="flex gap-2 mb-3">
              <input
                id="api-key"
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                value={form.apiKey}
                onChange={e => setForm({ ...form, apiKey: e.target.value })}
                placeholder="sk-…"
                className={field}
              />
              <button type="button" onClick={() => setShowKey(v => !v)} className="shrink-0 rounded-xl border border-border px-3 text-xs text-muted hover:text-foreground">
                {showKey ? 'Hide' : 'Show'}
              </button>
            </div>

            <label className="block text-xs font-semibold text-muted mb-1" htmlFor="api-base">Base URL <span className="font-normal">(optional)</span></label>
            <input
              id="api-base"
              value={form.baseURL}
              onChange={e => setForm({ ...form, baseURL: e.target.value })}
              placeholder="Leave empty for OpenAI, e.g. https://api.deepseek.com/v1"
              className={`${field} mb-3`}
            />

            <label className="block text-xs font-semibold text-muted mb-1" htmlFor="api-model">Model <span className="font-normal">(optional)</span></label>
            <input
              id="api-model"
              value={form.model}
              onChange={e => setForm({ ...form, model: e.target.value })}
              placeholder="gpt-4o-mini"
              className={`${field} mb-5`}
            />

            <div className="flex items-center justify-between">
              <button type="button" onClick={clear} className="text-sm text-muted hover:text-error">Remove key</button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setOpen(false)} className="rounded-xl px-4 py-2 text-sm text-muted hover:text-foreground">Cancel</button>
                <button type="button" onClick={save} disabled={!form.apiKey.trim()} className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-white disabled:opacity-40">
                  Save
                </button>
              </div>
            </div>
            {serverHasKey && !form.apiKey && (
              <p className="mt-4 text-xs text-muted">This server already has a key configured, so this is optional.</p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
