import type { AgentResponse } from '@tapreview/shared';
import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { apiPost, errorMessage } from '../../lib/api';
import { safeNextPath } from '../../lib/paths';
import { useDocumentTitle } from '../../lib/useDocumentTitle';

const fieldClass = 'w-full pl-10 pr-space-md py-3 bg-surface-container-lowest rounded-lg text-body-md focus:outline-none focus:ring-2 focus:ring-primary shadow-sm';

export function LoginPage() {
  useDocumentTitle('Agent sign in');
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setSubmitting] = useState(false);

  async function signIn(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiPost<AgentResponse>('/api/auth/login', { email, password });
      navigate(safeNextPath(search.get('next')), { replace: true });
    } catch (signInError) {
      setError(errorMessage(signInError, 'Could not sign in. Check your connection and try again.'));
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-[100dvh] w-full flex justify-center items-start sm:items-center px-margin py-space-xl bg-background">
      <div className="w-full max-w-[440px] bg-surface-container-low rounded-xl shadow-md p-space-lg sm:p-space-xl flex flex-col gap-space-lg">
        <div className="flex items-center gap-space-sm">
          <span className="w-10 h-10 rounded-lg bg-primary flex items-center justify-center">
            <Icon name="nfc" className="text-on-primary text-[22px]" />
          </span>
          <div>
            <h1 className="text-headline-sm text-on-surface leading-tight">TapReview Dhoraji</h1>
            <p className="text-label-sm text-primary">Agent &amp; Admin Portal</p>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-space-sm rounded-lg bg-error-container text-on-error-container px-space-md py-space-sm text-label-md" role="alert">
            <Icon name="error" className="text-[20px]" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={signIn} className="flex flex-col gap-space-md">
          <div>
            <label className="block text-label-md text-on-surface mb-1.5" htmlFor="email">
              Email
            </label>
            <div className="relative flex items-center">
              <Icon name="mail" className="text-outline absolute left-3 pointer-events-none text-[20px]" />
              <input className={fieldClass} id="email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required autoFocus />
            </div>
          </div>
          <div>
            <label className="block text-label-md text-on-surface mb-1.5" htmlFor="password">
              Password
            </label>
            <div className="relative flex items-center">
              <Icon name="key" className="text-outline absolute left-3 pointer-events-none text-[20px]" />
              <input className={fieldClass} id="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
            </div>
          </div>
          <button type="submit" disabled={isSubmitting} className="min-h-[56px] inline-flex items-center justify-center gap-2 rounded-lg bg-primary text-on-primary text-label-lg hover:bg-primary-container shadow-md active:scale-[0.98] disabled:opacity-60">
            <Icon name="login" className="text-[20px]" />
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="text-label-sm text-on-surface-variant text-center">Agents only. Ask an admin to add your account.</p>
      </div>
    </main>
  );
}
