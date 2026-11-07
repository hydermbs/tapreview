import { POSITIVE_RATING_MIN, type PublicStand } from '@tapreview/shared';
import { useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { useNavigate } from 'react-router';
import { GoogleIcon, StarIcon } from '../../components/brand-icons';
import { Avatar } from '../../components/Avatar';
import { CustomerShell, PoweredBy, PreviewRibbon } from '../../components/customer';
import { Icon } from '../../components/Icon';
import { newEventId, sendEvent } from '../../lib/events';
import { feedbackPath, type Visit } from '../../lib/paths';
import { useDocumentTitle } from '../../lib/useDocumentTitle';

const STARS = [1, 2, 3, 4, 5] as const;
const ARROW_STEPS: ReadonlyMap<string, number> = new Map([
  ['ArrowRight', 1],
  ['ArrowUp', 1],
  ['ArrowLeft', -1],
  ['ArrowDown', -1],
]);
const BOUNCE_MS = 180;
const CTA_BASE = 'w-full min-h-[56px] rounded-lg flex items-center justify-center gap-space-sm px-space-lg py-space-sm text-label-lg transition-all active:scale-[0.98]';
const BANNER_BASE = 'w-full mt-2 p-space-sm rounded-lg flex items-center justify-center gap-space-xs text-center transition-all';

const isPositive = (stars: number) => stars >= POSITIVE_RATING_MIN;
const newChoiceIds = () => ({ rating: newEventId(), googleClick: newEventId() });

interface CtaStyle {
  readonly className: string;
  readonly label: string;
}

const CTA_IDLE: CtaStyle = { className: `${CTA_BASE} bg-surface-container-high text-on-surface-variant pointer-events-none`, label: 'Tap a star to continue' };
const CTA_GOOGLE: CtaStyle = { className: `${CTA_BASE} bg-google text-white hover:bg-google-hover shadow-[0_6px_20px_rgba(66,133,244,0.25)]`, label: 'Continue to Google Reviews' };
const CTA_PRIVATE: CtaStyle = { className: `${CTA_BASE} bg-tertiary text-on-tertiary hover:bg-tertiary-container shadow-md`, label: 'Tell the Owner Privately' };

function ctaStyleFor(rating: number): CtaStyle {
  if (rating === 0) return CTA_IDLE;
  return isPositive(rating) ? CTA_GOOGLE : CTA_PRIVATE;
}

function ctaHrefFor(rating: number, stand: PublicStand, visit: Visit): string | undefined {
  if (rating === 0) return undefined;
  return isPositive(rating) ? stand.reviewUrl : feedbackPath(stand.standId, visit, rating);
}

function CtaIcon({ rating }: { readonly rating: number }) {
  if (rating === 0) return null;
  return isPositive(rating) ? <GoogleIcon /> : <Icon name="support_agent" className="text-[20px]" />;
}

interface RatingPageProps {
  readonly stand: PublicStand;
  readonly visit: Visit;
}

function SourceBadge({ source }: { readonly source: Visit['source'] }) {
  if (source === 'unknown') return <span />;
  return (
    <span className="inline-flex items-center gap-space-xs px-space-sm py-1 rounded-full bg-surface-container text-on-surface-variant text-label-sm">
      <Icon name={source === 'nfc' ? 'contactless' : 'qr_code_scanner'} className="text-[16px] text-primary" />
      <span>{source === 'nfc' ? 'NFC Tap' : 'QR Scan'}</span>
    </span>
  );
}

function StatusBanner({ rating }: { readonly rating: number }) {
  if (rating === 0) {
    return (
      <div className={`${BANNER_BASE} bg-surface-container text-on-surface-variant`} aria-live="polite">
        <Icon name="touch_app" className="text-[18px] text-primary" />
        <span className="text-label-md">Tap a star to rate your visit.</span>
      </div>
    );
  }
  const isPositiveRating = isPositive(rating);
  return (
    <div className={`${BANNER_BASE} ${isPositiveRating ? 'bg-primary-fixed/60 text-on-primary-fixed-variant' : 'bg-tertiary-fixed text-on-tertiary-fixed-variant'}`} aria-live="polite">
      <Icon name={isPositiveRating ? 'stars' : 'support_agent'} className={`text-[18px] ${isPositiveRating ? 'text-primary' : 'text-tertiary'}`} />
      <span className="text-label-md">{isPositiveRating ? 'Share your love on Google! It takes just 10 seconds.' : 'Help us improve — tell the owner privately what went wrong.'}</span>
    </div>
  );
}

export function RatingPage({ stand, visit }: RatingPageProps) {
  useDocumentTitle(`Rate ${stand.merchant.name}`);
  const [rating, setRating] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);
  const [bouncing, setBouncing] = useState<number | null>(null);
  const [highlights, setHighlights] = useState<ReadonlySet<string>>(new Set());
  const choiceIds = useRef(newChoiceIds());
  const navigate = useNavigate();
  const starRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const painted = hovered ?? rating;
  const isPositiveRating = isPositive(rating);
  const ctaHref = ctaHrefFor(rating, stand, visit);
  const ctaStyle = ctaStyleFor(rating);

  function selectRating(stars: number): void {
    if (stars !== rating) choiceIds.current = newChoiceIds();
    setRating(stars);
  }

  function tapStar(stars: number): void {
    setBouncing(stars);
    setTimeout(() => setBouncing(null), BOUNCE_MS);
    selectRating(stars);
  }

  function handleStarKey(event: KeyboardEvent<HTMLDivElement>): void {
    const step = ARROW_STEPS.get(event.key);
    if (step === undefined) return;
    event.preventDefault();
    const next = Math.min(STARS.length, Math.max(1, rating + step));
    selectRating(next);
    starRefs.current[next - 1]?.focus();
  }

  function toggleHighlight(tag: string): void {
    setHighlights((current) => {
      const next = new Set(current);
      if (next.has(tag)) next.delete(tag);
      else next.add(tag);
      return next;
    });
  }

  function handleCta(event: MouseEvent<HTMLAnchorElement>): void {
    recordChoice();
    // The private page is part of this app: move there without reloading. Google is a real page change.
    if (rating === 0 || isPositiveRating || event.defaultPrevented || !ctaHref) return;
    event.preventDefault();
    navigate(ctaHref);
  }

  function recordChoice(): void {
    if (visit.isPreview || rating === 0) return;
    const base = { standId: stand.standId, source: visit.source, stars: rating, tags: isPositiveRating ? [...highlights] : [] };
    sendEvent({ eventId: choiceIds.current.rating, type: 'rating', ...base });
    if (isPositiveRating) sendEvent({ eventId: choiceIds.current.googleClick, type: 'google_click', ...base });
  }

  return (
    <CustomerShell>
      <div className="w-full max-w-[540px] bg-surface-container-low rounded-xl shadow-md p-space-md sm:p-space-lg flex flex-col gap-space-lg">
        <PreviewRibbon isPreview={visit.isPreview} />

        <div className="flex items-center justify-between gap-space-sm">
          <SourceBadge source={visit.source} />
          {stand.locationNote && (
            <span className="inline-flex items-center gap-1 text-label-sm text-on-surface-variant">
              <span className="w-2 h-2 rounded-full bg-secondary" aria-hidden="true" />
              <span>{stand.locationNote}</span>
            </span>
          )}
        </div>

        <div className="flex flex-col items-center text-center gap-space-sm">
          <div className="relative w-20 h-20 rounded-full bg-surface-container-lowest p-1 shadow-sm flex items-center justify-center">
            <Avatar name={stand.merchant.name} imageUrl={stand.merchant.logoUrl} textClassName="text-headline-sm" />
            <span className="absolute -bottom-1 -right-1 bg-secondary text-on-secondary rounded-full p-0.5 shadow-sm flex items-center justify-center">
              <Icon name="verified" className="text-[14px]" />
            </span>
          </div>
          <div className="flex flex-col items-center">
            <span className="inline-block px-space-sm py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-label-sm tracking-wider uppercase mb-1">{stand.merchant.name}</span>
            <h1 className="text-headline-sm sm:text-headline-md text-on-surface font-bold tracking-tight">How was your experience today?</h1>
            <p className="text-body-sm text-on-surface-variant mt-1 max-w-sm">Tap a star below to rate your visit in under 5 seconds.</p>
          </div>
        </div>

        <div className="flex flex-col items-center gap-space-sm bg-surface-container-lowest rounded-xl p-space-md shadow-sm">
          <div
            className="w-full flex justify-center items-center gap-1 sm:gap-3"
            role="radiogroup"
            aria-label="Rate your visit from 1 to 5 stars"
            onKeyDown={handleStarKey}
            onMouseLeave={() => setHovered(null)}
          >
            {STARS.map((value, index) => {
              const isLit = value <= painted;
              const isTabStop = rating === 0 ? index === 0 : value === rating;
              return (
                <button
                  key={value}
                  ref={(element) => {
                    starRefs.current[index] = element;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={value === rating}
                  aria-label={`${value} star${value > 1 ? 's' : ''}`}
                  tabIndex={isTabStop ? 0 : -1}
                  data-rating={value}
                  onClick={() => tapStar(value)}
                  onMouseEnter={() => setHovered(value)}
                  className={`flex flex-col items-center justify-center min-w-[56px] min-h-[64px] rounded-lg transition-transform active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${bouncing === value ? 'scale-110' : ''}`}
                >
                  <StarIcon className={`w-10 h-10 transition-colors ${isLit ? 'text-star' : 'text-outline-variant'}`} />
                  <span className={`text-label-sm mt-1 font-semibold ${isLit ? 'text-on-surface' : 'text-on-surface-variant'}`}>{value}</span>
                </button>
              );
            })}
          </div>
          <StatusBanner rating={rating} />
        </div>

        {isPositiveRating && stand.highlights.length > 0 && (
          <div className="flex flex-col gap-space-xs">
            <span className="text-label-sm text-on-surface-variant font-medium tracking-wide uppercase px-1">Quick Highlights (Optional)</span>
            <div className="flex flex-wrap gap-2">
              {stand.highlights.map((tag) => {
                const isSelected = highlights.has(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleHighlight(tag)}
                    className={`px-space-md py-2 rounded-full text-label-sm transition-all duration-150 min-h-[44px] flex items-center justify-center ${isSelected ? 'bg-inverse-surface text-inverse-on-surface shadow-sm font-semibold' : 'bg-surface-container text-on-surface hover:bg-surface-container-high'}`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2 pt-1">
          <a href={ctaHref} aria-disabled={rating === 0 || undefined} onClick={handleCta} className={ctaStyle.className} data-testid="primary-cta">
            <CtaIcon rating={rating} />
            <span>{ctaStyle.label}</span>
            {rating !== 0 && <Icon name="arrow_forward" className="text-[18px]" />}
          </a>
          <p className={`text-center text-label-sm text-on-surface-variant flex items-center justify-center gap-1 ${rating === 0 ? 'invisible' : ''}`}>
            <Icon name={isPositiveRating ? 'open_in_new' : 'lock'} className="text-[14px] text-primary" />
            <span>{isPositiveRating ? 'Opens directly in Google Maps' : 'Goes straight to the owner on WhatsApp'}</span>
          </p>
        </div>

        <PoweredBy />
      </div>
    </CustomerShell>
  );
}
