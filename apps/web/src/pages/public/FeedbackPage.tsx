import { MAX_DETAILS_LENGTH, type PublicStand } from '@tapreview/shared';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { WhatsappIcon } from '../../components/brand-icons';
import { Avatar } from '../../components/Avatar';
import { CustomerShell, PreviewRibbon } from '../../components/customer';
import { Icon } from '../../components/Icon';
import { newEventId, sendEvent } from '../../lib/events';
import { ratingPath, type Visit } from '../../lib/paths';
import { useDocumentTitle } from '../../lib/useDocumentTitle';
import { buildWhatsappMessage, whatsappUrl } from '../../lib/whatsapp';

const NEAR_LIMIT = 220;

interface FeedbackPageProps {
  readonly stand: PublicStand;
  readonly visit: Visit;
  readonly stars: number;
}

export function FeedbackPage({ stand, visit, stars }: FeedbackPageProps) {
  useDocumentTitle(`Message ${stand.merchant.name}`);
  const [issues, setIssues] = useState<readonly string[]>([]);
  const [details, setDetails] = useState('');
  const whatsappEventId = useRef(newEventId());

  const trimmedDetails = details.trim().slice(0, MAX_DETAILS_LENGTH);
  const message = buildWhatsappMessage({
    ownerName: stand.owner.name,
    merchantName: stand.merchant.name,
    branchNote: stand.merchant.branchNote,
    stars,
    issues,
    details: trimmedDetails,
  });

  function toggleIssue(issue: string): void {
    setIssues((current) => (current.includes(issue) ? current.filter((item) => item !== issue) : [...current, issue]));
  }

  function recordWhatsappClick(): void {
    if (visit.isPreview) return;
    sendEvent({
      eventId: whatsappEventId.current,
      type: 'whatsapp_click',
      standId: stand.standId,
      source: visit.source,
      stars,
      tags: issues,
      ...(trimmedDetails ? { details: trimmedDetails } : {}),
    });
  }

  return (
    <CustomerShell>
      <div className="w-full max-w-[560px] bg-surface-container-lowest rounded-xl shadow-[0_12px_40px_-6px_rgba(17,28,45,0.08),0_4px_16px_rgba(17,28,45,0.04)] p-space-md sm:p-space-lg flex flex-col gap-space-md">
        <PreviewRibbon isPreview={visit.isPreview} />

        <div className="flex items-center justify-between gap-space-xs flex-wrap">
          <div className="inline-flex items-center gap-1.5 px-space-sm py-1 rounded-full bg-surface-container text-on-surface-variant text-label-sm">
            <Icon name="lock" filled className="text-[15px] text-tertiary" />
            <span>Private &amp; Confidential</span>
          </div>
          <div className="inline-flex items-center gap-1.5 px-space-sm py-1 rounded-full bg-secondary-fixed/30 text-secondary text-label-sm">
            <Icon name="bolt" className="text-[15px] text-secondary" />
            <span>Straight to the Owner</span>
          </div>
        </div>

        <div className="flex items-start gap-space-md pt-space-xs">
          <div className="w-14 h-14 rounded-full bg-tertiary-fixed/40 flex items-center justify-center shrink-0 shadow-sm">
            <Icon name="sentiment_dissatisfied" filled className="text-tertiary text-[28px]" />
          </div>
          <div className="flex flex-col gap-1 min-w-0">
            <span className="text-label-sm uppercase tracking-wider text-tertiary font-semibold">Step 2 of 2 · {stand.merchant.name}</span>
            <h1 className="text-headline-md text-on-surface tracking-tight">We're sorry we missed the mark!</h1>
            <p className="text-body-sm text-on-surface-variant leading-relaxed">Tell the owner what went wrong on WhatsApp so they can fix it right away.</p>
          </div>
        </div>

        <div className="bg-surface-container-low rounded-lg p-space-sm flex flex-wrap items-center justify-between gap-space-sm">
          <div className="flex items-center gap-space-sm min-w-0">
            <div className="relative w-10 h-10 rounded-full shrink-0 bg-surface-variant">
              <Avatar name={stand.owner.name} imageUrl={stand.owner.photoUrl} textClassName="text-label-md" />
              <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-whatsapp ring-2 ring-surface-container-lowest" aria-hidden="true" />
            </div>
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-1">
                <span className="text-label-md text-on-surface truncate">{stand.owner.name}</span>
                <Icon name="verified" filled className="text-primary text-[16px]" />
              </div>
              <span className="text-label-sm text-on-surface-variant">Owner · on WhatsApp</span>
            </div>
          </div>
          <div className="shrink-0 flex items-center gap-1 bg-surface-container px-2 py-1 rounded text-label-sm text-on-surface-variant">
            <Icon name="star" filled className="text-[14px] text-tertiary" />
            <span>Your rating: {stars}★</span>
          </div>
        </div>

        <fieldset className="flex flex-col gap-space-xs">
          <legend className="w-full flex items-center justify-between mb-space-xs">
            <span className="text-label-md text-on-surface">
              What went wrong? <span className="text-body-sm text-on-surface-variant font-normal">(Tap to select)</span>
            </span>
            {issues.length > 0 && <span className="text-label-sm text-tertiary">{issues.length} selected</span>}
          </legend>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {stand.issues.map((issue) => {
              const isSelected = issues.includes(issue);
              return (
                <button
                  key={issue}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => toggleIssue(issue)}
                  className={`flex items-center justify-between gap-2 px-space-md py-3 min-h-[56px] rounded-xl text-left transition-all active:scale-[0.98] select-none ${isSelected ? 'bg-on-surface text-on-primary shadow-sm' : 'bg-surface-container text-on-surface'}`}
                >
                  <span className="text-label-md leading-tight">{issue}</span>
                  <Icon name={isSelected ? 'check_circle' : 'radio_button_unchecked'} className={`text-[18px] ${isSelected ? 'text-secondary-fixed' : 'text-outline opacity-40'}`} />
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label className="text-label-md text-on-surface" htmlFor="feedback-details">
              Additional details <span className="text-on-surface-variant font-normal">(optional)</span>
            </label>
            <span className={`text-label-sm ${details.length >= NEAR_LIMIT ? 'text-tertiary' : 'text-outline'}`}>
              {details.length} / {MAX_DETAILS_LENGTH}
            </span>
          </div>
          <div className="bg-surface-container-low rounded-xl p-space-sm focus-within:bg-surface-container-lowest focus-within:shadow-[0_0_0_2px_#0058bd] transition-all">
            <textarea
              id="feedback-details"
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              maxLength={MAX_DETAILS_LENGTH}
              rows={3}
              placeholder="Tell us a bit more so we can make it right..."
              className="w-full bg-transparent text-on-surface placeholder:text-outline focus:outline-none resize-none text-body-md leading-relaxed"
            />
          </div>
        </div>

        <div className="bg-surface-container-low/70 rounded-lg p-space-sm flex items-start gap-space-sm">
          <Icon name="chat" className="text-[18px] text-secondary shrink-0 pt-0.5" />
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-label-sm text-on-surface-variant">WhatsApp message preview:</span>
            <p className="text-body-sm text-on-surface italic whitespace-pre-line line-clamp-4">“{message}”</p>
          </div>
        </div>

        <div className="flex flex-col gap-space-xs pt-space-xs">
          <a
            href={whatsappUrl(stand.whatsappNumber, message)}
            rel="noopener noreferrer"
            onClick={recordWhatsappClick}
            data-testid="whatsapp-cta"
            className="group w-full min-h-[56px] py-3.5 px-space-lg rounded-xl bg-whatsapp hover:bg-whatsapp-hover active:scale-[0.98] text-white flex items-center justify-center gap-space-sm shadow-[0_6px_20px_rgba(37,211,102,0.30)] transition-all"
          >
            <WhatsappIcon />
            <span className="text-label-lg font-bold leading-none tracking-tight">Send to Owner via WhatsApp</span>
            <Icon name="arrow_forward" className="text-[20px] transition-transform group-hover:translate-x-1" />
          </a>
          <p className="text-label-sm text-on-surface-variant text-center">Opens WhatsApp with your message ready — sent from your own number.</p>
          <div className="flex flex-col items-center gap-1 pt-space-xs">
            <Link to={ratingPath(stand.standId, visit)} className="text-label-md text-on-surface-variant hover:text-on-surface py-2 px-3 rounded-full hover:bg-surface-container-low flex items-center gap-1">
              <Icon name="arrow_back" className="text-[16px]" />
              <span>Back to rating</span>
            </Link>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 bg-surface-container-low/50 -mx-space-md sm:-mx-space-lg -mb-space-md sm:-mb-space-lg px-space-md sm:px-space-lg py-space-sm rounded-b-xl">
          <div className="flex items-center gap-1.5 text-on-surface-variant">
            <Icon name="security" filled className="text-[16px] text-secondary" />
            <span className="text-label-sm">Your message goes from your WhatsApp to the owner only</span>
          </div>
          <span className="text-label-sm text-outline font-medium">Powered by TapReview Dhoraji</span>
        </div>
      </div>
    </CustomerShell>
  );
}
