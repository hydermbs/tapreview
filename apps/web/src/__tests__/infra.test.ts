import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, errorMessage } from '../lib/api';
import { loadChunk } from '../lib/loadChunk';
import config from '../../vercel.json';

describe('errorMessage', () => {
  it('shows API sentences but not bare error codes', () => {
    expect(errorMessage(new ApiError(403, { error: 'Changes are only accepted from the portal.' }), 'fallback')).toBe('Changes are only accepted from the portal.');
    expect(errorMessage(new ApiError(404, { error: 'not_found' }), 'fallback')).toBe('fallback');
    expect(errorMessage(new ApiError(502, '<html>Bad gateway</html>'), 'fallback')).toBe('fallback');
    expect(errorMessage(new TypeError('Failed to fetch'), 'fallback')).toBe('fallback');
  });
});

describe('loadChunk', () => {
  afterEach(() => {
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it('reloads once when a chunk from an old deploy is missing, then gives up', async () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    const missing = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));

    void loadChunk(missing);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reload).toHaveBeenCalledTimes(1);

    await expect(loadChunk(missing)).rejects.toThrow('dynamically imported module');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('clears the reload marker after a successful load', async () => {
    sessionStorage.setItem('tapreview:chunk-reload', '1');
    await expect(loadChunk(async () => 'module')).resolves.toBe('module');
    expect(sessionStorage.getItem('tapreview:chunk-reload')).toBeNull();
  });
});

describe('vercel.json', () => {
  it('forwards /api before the SPA fallback, and never serves index.html for assets', () => {
    expect(config.rewrites[0]?.source).toBe('/api/:path*');
    expect(config.rewrites[1]).toEqual({ source: '/((?!assets/).*)', destination: '/index.html' });
  });

  it('sends a strict CSP and HSTS, and only builds production', () => {
    const headers = new Map((config.headers.find((rule) => rule.source === '/(.*)')?.headers ?? []).map((header) => [header.key, header.value]));
    expect(headers.get('Content-Security-Policy')).toContain("script-src 'self'");
    expect(headers.get('Strict-Transport-Security')).toContain('max-age=');
    expect(config.ignoreCommand).toContain('VERCEL_ENV');
  });
});
