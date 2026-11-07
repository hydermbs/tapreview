import type { AgentResponse } from '@tapreview/shared';
import { NavLink, Outlet, useLoaderData, useLocation, useNavigate, type LoaderFunctionArgs } from 'react-router';
import { Icon } from '../../components/Icon';
import { useState } from 'react';
import { Notice } from '../../components/admin';
import { adminGet, apiPost, errorMessage } from '../../lib/api';

export async function adminLayoutLoader({ request }: LoaderFunctionArgs): Promise<AgentResponse> {
  return adminGet<AgentResponse>('/api/auth/me', new URL(request.url));
}

const navClass = ({ isActive }: { isActive: boolean }) =>
  `px-space-md py-space-sm rounded-lg text-label-md whitespace-nowrap transition-all ${
    isActive ? 'bg-primary-container text-on-primary-container shadow-sm' : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
  }`;

export function AdminLayout() {
  const { agent } = useLoaderData<AgentResponse>();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isMerchantsSection = pathname === '/admin' || pathname.startsWith('/admin/merchants');

  const [signOutError, setSignOutError] = useState<string | null>(null);

  /** Only leaves the portal once the server has revoked the session; on a shared phone a silent failure would leave it signed in. */
  async function signOut(): Promise<void> {
    setSignOutError(null);
    try {
      await apiPost('/api/auth/logout');
      navigate('/login');
    } catch (error) {
      setSignOutError(errorMessage(error, 'Signing out failed, so you are still signed in. Check your connection and try again.'));
    }
  }

  return (
    <div className="min-h-[100dvh] bg-surface">
      <header className="sticky top-0 z-50 bg-surface/90 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
        <div className="min-h-16 w-full px-margin lg:px-gutter-desktop py-space-sm flex flex-wrap items-center justify-between gap-space-md">
          <NavLink to="/admin" end className="flex items-center gap-space-sm">
            <span className="w-9 h-9 rounded-lg bg-primary flex items-center justify-center">
              <Icon name="nfc" className="text-on-primary text-[20px]" />
            </span>
            <span className="flex flex-col">
              <span className="text-label-lg text-on-surface tracking-tight leading-none">TapReview Dhoraji</span>
              <span className="text-label-sm text-primary">Agent &amp; Admin Portal</span>
            </span>
          </NavLink>
          <nav className="order-last w-full md:order-none md:w-auto flex items-center gap-space-xs p-space-xs bg-surface-container-low rounded-xl overflow-x-auto" aria-label="Admin sections">
            <NavLink to="/admin" end className={() => navClass({ isActive: isMerchantsSection })}>
              Merchants &amp; Onboarding
            </NavLink>
            <NavLink to="/admin/stands" className={navClass}>
              Stands &amp; Hardware
            </NavLink>
            <span className="px-space-md py-space-sm rounded-lg text-label-md whitespace-nowrap text-outline cursor-not-allowed" title="Arrives in Phase 4">
              Subscription Billing
            </span>
            <span className="px-space-md py-space-sm rounded-lg text-label-md whitespace-nowrap text-outline cursor-not-allowed" title="Arrives in Phase 4">
              Reports
            </span>
          </nav>
          <div className="flex items-center gap-space-md">
            <div className="hidden sm:flex flex-col text-right">
              <span className="text-label-md text-on-surface leading-tight">{agent.name}</span>
              <span className="text-label-sm text-secondary flex items-center justify-end gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-secondary" aria-hidden="true" />
                {agent.role === 'admin' ? 'Admin' : 'Field Agent'}
              </span>
            </div>
            <button type="button" onClick={signOut} className="w-9 h-9 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant" title="Sign out" aria-label="Sign out">
              <Icon name="logout" className="text-[18px]" />
            </button>
          </div>
        </div>
      </header>
      <main className="w-full px-margin sm:px-gutter-tablet lg:px-gutter-desktop py-space-md sm:py-space-lg flex flex-col gap-space-lg">
        {signOutError && <Notice tone="error">{signOutError}</Notice>}
        <Outlet />
      </main>
      <footer className="w-full px-margin lg:px-gutter-desktop py-space-lg text-label-sm text-on-surface-variant flex flex-col sm:flex-row justify-between gap-space-sm">
        <span>TapReview Dhoraji Operations · Field agent portal</span>
        <span className="text-outline">Times shown in Pakistan time (PKT)</span>
      </footer>
    </div>
  );
}
