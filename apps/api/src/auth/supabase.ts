import { createClient, type AuthError, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { fetchWithTimeout } from '../repositories/supabase.js';
import { RepositoryUnavailableError, type AuthProvider, type AuthSession } from '../repositories/types.js';

interface SupabaseAuthOptions {
  readonly url: string;
  readonly anonKey: string;
  readonly serviceClient: SupabaseClient;
}

function toSession(session: Session): AuthSession {
  return { accessToken: session.access_token, refreshToken: session.refresh_token, expiresInSeconds: session.expires_in };
}

/** 4xx means the credentials or token are wrong; anything else (network, 5xx) is an outage. */
function isRejection(error: AuthError): boolean {
  return error.status !== undefined && error.status >= 400 && error.status < 500;
}

function unavailable(operation: string, error: AuthError): RepositoryUnavailableError {
  return new RepositoryUnavailableError(`${operation} failed: ${error.message}`, { cause: error });
}

export function createSupabaseAuth({ url, anonKey, serviceClient }: SupabaseAuthOptions): AuthProvider {
  // A fresh client per call: a signed-in client would start sending the user's token instead of its key.
  const userClient = () =>
    createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: fetchWithTimeout } });

  return {
    async signIn(email, password) {
      const { data, error } = await userClient().auth.signInWithPassword({ email, password });
      if (error && isRejection(error)) return null;
      if (error) throw unavailable('sign in', error);
      return data.session ? toSession(data.session) : null;
    },
    async refresh(refreshToken) {
      const { data, error } = await userClient().auth.refreshSession({ refresh_token: refreshToken });
      if (error && isRejection(error)) return null;
      if (error) throw unavailable('refresh session', error);
      return data.session ? toSession(data.session) : null;
    },
    async verify(accessToken) {
      const { data, error } = await serviceClient.auth.getUser(accessToken);
      if (error && isRejection(error)) return null;
      if (error) throw unavailable('verify session', error);
      return data.user.email ? { userId: data.user.id, email: data.user.email } : null;
    },
    async signOut(accessToken) {
      const { error } = await serviceClient.auth.admin.signOut(accessToken, 'local');
      if (error && !isRejection(error)) throw unavailable('sign out', error);
    },
  };
}
