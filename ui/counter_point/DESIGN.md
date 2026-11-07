---
name: Counter Point
colors:
  surface: '#f9f9ff'
  surface-dim: '#cfdaf2'
  surface-bright: '#f9f9ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f0f3ff'
  surface-container: '#e7eeff'
  surface-container-high: '#dee8ff'
  surface-container-highest: '#d8e3fb'
  on-surface: '#111c2d'
  on-surface-variant: '#424753'
  inverse-surface: '#263143'
  inverse-on-surface: '#ecf1ff'
  outline: '#727785'
  outline-variant: '#c2c6d5'
  surface-tint: '#005ac1'
  primary: '#0058bd'
  on-primary: '#ffffff'
  primary-container: '#2771df'
  on-primary-container: '#fefcff'
  inverse-primary: '#adc6ff'
  secondary: '#006d2f'
  on-secondary: '#ffffff'
  secondary-container: '#5dfd8a'
  on-secondary-container: '#007232'
  tertiary: '#825100'
  on-tertiary: '#ffffff'
  tertiary-container: '#a36700'
  on-tertiary-container: '#fffbff'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#d8e2ff'
  primary-fixed-dim: '#adc6ff'
  on-primary-fixed: '#001a41'
  on-primary-fixed-variant: '#004494'
  secondary-fixed: '#66ff8e'
  secondary-fixed-dim: '#3de273'
  on-secondary-fixed: '#002109'
  on-secondary-fixed-variant: '#005322'
  tertiary-fixed: '#ffddb8'
  tertiary-fixed-dim: '#ffb95f'
  on-tertiary-fixed: '#2a1700'
  on-tertiary-fixed-variant: '#653e00'
  background: '#f9f9ff'
  on-background: '#111c2d'
  surface-variant: '#d8e3fb'
typography:
  display-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 40px
    fontWeight: '700'
    lineHeight: 48px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 40px
    letterSpacing: -0.02em
  headline-lg-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 26px
    fontWeight: '700'
    lineHeight: 34px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
  body-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 18px
    fontWeight: '400'
    lineHeight: 28px
  body-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  body-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  label-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 24px
    letterSpacing: 0.01em
  label-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
    letterSpacing: 0.01em
  label-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0.02em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  gutter-tablet: 1.5rem
  gutter-desktop: 2rem
  margin: 1rem
  margin-tablet: 2rem
  margin-desktop: 3rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.5rem
---

## Brand & Style
The design system powers immediate, physical-to-digital review capture directly at points of sale, counters, and salon reception desks. Operating under extreme time constraints—where customers interact while bagging items, waiting for coffee, or settling bills—the visual identity emphasizes instant clarity, zero cognitive friction, and rapid completion. 

The aesthetic is Modern Tactile Minimalism: stark white airiness, soft surface separation, and familiar high-trust color anchors. It borrows the pristine utility of modern service OS interfaces while preserving consumer confidence through recognizable platform hooks (Google Reviews and WhatsApp). Interfaces evoke an open, welcoming, and hyper-legible posture that feels responsive to direct touch under varying retail lighting environments.

## Colors
The palette balances pure functional whites with distinct channel actions:

- **Primary (`#4285F4` - Google Blue)**: Governs the primary conversion vector, Google review routing, active form elements, and focused states.
- **Secondary (`#25D366` - WhatsApp Green)**: Reserved strictly for immediate customer support, direct feedback routing, and high-satisfaction resolution paths.
- **Tertiary (`#F59E0B` - Amber Gold)**: Exclusively designated for star ratings, NPS satisfaction tiers, and celebratory reward badges.
- **Neutral (`#1E293B` - Deep Slate)**: Replaces pure black to ensure high-contrast legibility without harsh visual vibration under intense counter-top lighting.

Background surfaces rely on an ultra-clean foundation: Base Canvas at `#FFFFFF` paired with Nested Containers and Surface Cards at `#F8F9FA`. Subdued borders utilize `#E2E8F0` to maintain crisp structural definitions without muddying the minimalist aesthetic.

## Typography
Plus Jakarta Sans is utilized uniformly across headlines, body copy, and interactive labels. Its generous x-height, wide apertures, and friendly geometric architecture provide superior readability on glass displays from tilted angles and arms-length distances. 

To preserve rapid legibility in fast-paced retail flows:
- Never set feedback survey questions below `headline-sm` (20px).
- Labels inside touch surfaces must leverage medium-to-semibold weights (`500`–`600`) to remain sharp against saturated accent backgrounds.
- Large numerical ratings, star summaries, and callout statistics utilize tight letter spacing (`-0.02em`) to group information into digestible visual clusters.

## Layout & Spacing
The layout follows a centered single-column card model on mobile viewports (simulating hand-held NFC tap interactions) and a max-width container (540px) on fixed counter-top tablet kiosks to ensure targets remain within natural arm reach.

All primary touch interactive nodes must adhere to a strict minimum bounding box of 56px in height to prevent mistaps. Vertical flow is prioritized over lateral swiping: the eye scans from brand verification down through rating inputs to dispatch actions. Component padding relies heavily on `space-md` (16px) internally, scaling to `space-xl` (40px) for separating major assessment blocks.

## Elevation & Depth
Depth is created through clean tonal separation paired with subtle, low-opacity ambient shadows that ground interactive items above the pure white canvas:

- **Flat Floor (`#FFFFFF`)**: The canvas root layer.
- **Card Containers (`#F8F9FA`)**: Delineated by a hairline outline (`1px solid #E2E8F0`) with no drop shadow, presenting an uncluttered surface for content grouping.
- **Active Interactive Surfaces**: Buttons, quick-feedback chips, and floating review triggers employ an ambient drop shadow: `0 4px 14px -2px rgba(30, 41, 59, 0.06), 0 2px 6px -1px rgba(30, 41, 59, 0.04)`.
- **Selected & Modal States**: Elevated dynamically using `0 12px 24px -4px rgba(30, 41, 59, 0.10)`. Colored buttons receive tinted glow diffusion matching their source token at 20% opacity (e.g., `0 6px 20px rgba(66, 133, 244, 0.25)` for Google CTA).

## Shapes
The shape language uses `roundedness: 2` (0.5rem base radius) to evoke friendliness, safety, and modern approachability. 

- Large container cards and main feedback frames utilize `rounded-xl` (1.5rem / 24px) for a soft, pebble-like presentation on counter screens.
- Standard actionable controls, input areas, and platform selection tiles take `rounded-lg` (1rem / 16px).
- Small functional tags, badges, and quick-filter pills utilize fully rounded pill contours (9999px) to contrast against squarer feedback tiles.

## Components

### Rating Selector (Gold Star & NPS)
The rating row is the primary visual centerpiece. Five star icons are spaced using `space-md` (16px), each resting inside a minimum 56x56px touch target. Unselected stars use a subtle border fill (`#E2E8F0`), while selected and hovered states glow with `#F59E0B`. Interactive feedback transitions instantly on touch with a subtle scale-up effect (1.1x).

### Primary Action Buttons
Buttons feature high tactile affordance:
- **Google Review Primary**: Solid `#4285F4` background, white label, full-width with a minimum height of 56px, containing an authentic Google monochrome 'G' icon for verification.
- **WhatsApp Support Action**: Solid `#25D366` background, white label, designed for secondary resolution or direct-to-manager escalation.
- **Micro-Interaction**: Tap states briefly depress scale by 2% (0.98) with an active elevation reduction to signal confirmed input.

### Quick-Tags (Chips)
Used for instant attribute selection ("Fast Service", "Clean Environment", "Friendly Staff"). Unselected chips use `#FFFFFF` background with a 1px border of `#E2E8F0` and `#1E293B` text. Selected chips transition to `#1E293B` background with white text, or fill with a 10% tint of the primary color with a `#4285F4` border.

### Input Fields & Textareas
Optional feedback boxes are styled with `#FFFFFF` background embedded inside the `#F8F9FA` card container. Default border is 1.5px solid `#E2E8F0`. Focus state triggers a clean 2px outline in `#4285F4` with a soft blue ambient halo. Placeholder text is rendered in `#94A3B8`.

### Feedback Cards
Grouped sections (Location Information, Rating Stage, Comment Area) reside in `#F8F9FA` cards with 24px padding (`space-lg`), softly rounding off the experience while keeping the customer oriented on completing one step at a time.