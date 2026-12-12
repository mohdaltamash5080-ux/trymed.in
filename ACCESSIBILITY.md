# Accessibility

Target: WCAG 2.1 AA.

## What was checked
- **Automated:** axe-core (WCAG 2.0/2.1 A and AA rules) was run in Chromium against 12 customer-facing pages: home, login, search, pharmacies, privacy, categories, cart, orders, account, notifications, support and checkout. Result after fixes: **0 violations**.
- **Fixed in that pass:** orange text (`#E88B32`, contrast 2.5:1) now uses a darker `accent-text` colour (`#9A5009`, 5.7:1) for text; the delivery-location button's accessible name now contains its visible text.
- **By design:** visible focus states, labelled form fields, `role="alert"` for errors, `role="status"` for confirmations, `role="timer"` on the payment countdown, text alternatives for icon-only buttons, no information conveyed by colour alone (order status always has text). The mobile app sets accessibility roles, labels and selected states on custom controls.

## What was NOT checked
- Automated tools find only a minority of real problems. **No manual screen-reader testing (NVDA, VoiceOver, TalkBack), keyboard-only walkthrough, zoom/reflow testing or user testing with disabled people has been done.**
- Pharmacy, admin and delivery pages were not included in the axe run.
- The tracking view is a schematic SVG; the textual status and ETA carry the same information, but this has not been tested with assistive technology.
- The mobile app was not tested on a device with TalkBack or VoiceOver.
- English only; no Hindi or other Indian-language support yet.
