import { createBrowserRouter, redirect, type RouteObject } from 'react-router';
import { loadChunk } from './lib/loadChunk';
import { feedbackLoader, ratingLoader } from './pages/public/loader';
import { CustomerErrorRoute, FeedbackRoute, RatingRoute } from './pages/public/routes';
import { StatePage } from './pages/public/StatePage';
import { RootLayout } from './RootLayout';

// Customer pages are bundled up front (a tap must render fast on mobile data); the agent portal is loaded on
// demand, so customers never download it.
export const routes: RouteObject[] = [
  {
    Component: RootLayout,
    children: [
      { path: '/', loader: () => redirect('/admin') },
      { path: '/r/:standId', loader: ratingLoader, Component: RatingRoute, ErrorBoundary: CustomerErrorRoute },
      { path: '/r/:standId/feedback', loader: feedbackLoader, Component: FeedbackRoute, ErrorBoundary: CustomerErrorRoute },
      { path: '/login', lazy: async () => ({ Component: (await loadChunk(() => import('./pages/admin/LoginPage'))).LoginPage }) },
      {
        path: '/admin',
        lazy: async () => {
          const { AdminLayout, adminLayoutLoader } = await loadChunk(() => import('./pages/admin/AdminLayout'));
          return { Component: AdminLayout, loader: adminLayoutLoader };
        },
        ErrorBoundary: CustomerErrorRoute,
        children: [
          {
            lazy: async () => ({ ErrorBoundary: (await loadChunk(() => import('./pages/admin/AdminErrorRoute'))).AdminErrorRoute }),
            children: [
              {
                index: true,
                lazy: async () => {
                  const { DashboardRoute, dashboardLoader } = await loadChunk(() => import('./pages/admin/DashboardPage'));
                  return { Component: DashboardRoute, loader: dashboardLoader };
                },
              },
              {
                path: 'merchants/:merchantId',
                lazy: async () => {
                  const { MerchantPage, merchantLoader } = await loadChunk(() => import('./pages/admin/MerchantPage'));
                  return { Component: MerchantPage, loader: merchantLoader };
                },
              },
              {
                path: 'stands',
                lazy: async () => {
                  const { StandsPage, standsLoader } = await loadChunk(() => import('./pages/admin/StandsPage'));
                  return { Component: StandsPage, loader: standsLoader };
                },
              },
            ],
          },
        ],
      },
      { path: '*', Component: () => <StatePage kind="not_found" /> },
    ],
  },
];

export const createRouter = () => createBrowserRouter(routes);
