const RELOAD_FLAG = 'tapreview:chunk-reload';

function readFlag(): string | null {
  try {
    return sessionStorage.getItem(RELOAD_FLAG);
  } catch {
    return null;
  }
}

function writeFlag(value: string | null): void {
  try {
    if (value === null) sessionStorage.removeItem(RELOAD_FLAG);
    else sessionStorage.setItem(RELOAD_FLAG, value);
  } catch {
    // Storage blocked (private mode): the worst case is one extra reload attempt.
  }
}

/**
 * Loads a lazy page chunk. After a deploy, a tab opened earlier asks for chunk files that no longer exist;
 * reload once to pick up the new build, and only show the error page if that does not help.
 */
export async function loadChunk<T>(importer: () => Promise<T>): Promise<T> {
  try {
    const module = await importer();
    writeFlag(null);
    return module;
  } catch (error) {
    if (readFlag() !== null) throw error;
    writeFlag('1');
    window.location.reload();
    return new Promise<never>(() => undefined);
  }
}
