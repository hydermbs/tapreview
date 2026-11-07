import type { ReactNode } from 'react';
import { Icon } from './Icon';

export function CustomerShell({ children }: { readonly children: ReactNode }) {
  return <main className="min-h-[100dvh] w-full flex justify-center items-start sm:items-center px-margin py-space-md sm:py-space-xl">{children}</main>;
}

export function PreviewRibbon({ isPreview }: { readonly isPreview: boolean }) {
  if (!isPreview) return null;
  return (
    <div className="flex items-center justify-center gap-space-xs rounded-lg bg-inverse-surface text-inverse-on-surface px-space-sm py-space-xs text-label-sm" role="status">
      <Icon name="visibility" className="text-[16px]" />
      <span>Preview — taps are not recorded</span>
    </div>
  );
}

export function PoweredBy() {
  return (
    <div className="flex flex-col items-center justify-center gap-1 text-center text-label-sm text-on-surface-variant">
      <div className="flex items-center gap-space-xs">
        <Icon name="lock" className="text-[16px] text-secondary" />
        <span>No app download required</span>
      </div>
      <p className="flex items-center gap-1 text-outline">
        <Icon name="touch_app" className="text-[14px]" />
        <span>Powered by TapReview Dhoraji</span>
      </p>
    </div>
  );
}
