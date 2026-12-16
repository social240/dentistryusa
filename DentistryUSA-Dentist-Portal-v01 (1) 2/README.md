# DentistryUSA — Authenticated Dentist Portal V1

Extract the ZIP. Open index.html, or serve this directory using `python -m http.server 8000` and visit http://localhost:8000. A local HTTP server is recommended for shared localStorage across pages.

All patient names, practice details, appointment records and metrics are fictional. Do not enter real patient information. No authentication, billing, messaging, insurance verification, credential verification, AI calls or production APIs are connected. State is browser-local and can be reset via the account menu. The dashboard date is fixed at December 16, 2026 for the sample.

The sidebar and compact authenticated workspace footer use DentistryUSA V10 branding; the public marketing footer is deliberately not included in the provider app. The six provider portraits and brand logo are reused from the V10 prototype.

## Page inventory

- `index.html` — Home
- `inbox.html` — Inbox — All bookings
- `inbox-new.html` — Inbox — New bookings
- `inbox-reschedules.html` — Inbox — Reschedules
- `inbox-cancellations.html` — Inbox — Cancellations
- `inbox-intake.html` — Inbox — Intake submissions
- `appointment-detail.html` — Appointment details
- `send-intake.html` — Send patient intake
- `intake-submissions.html` — Intake submission history
- `intake-settings.html` — Intake settings — Insurance & IDs
- `intake-settings-forms.html` — Intake settings — Forms
- `intake-settings-communications.html` — Intake settings — Communications
- `intake-settings-lead-time.html` — Intake settings — Lead time
- `calendar.html` — Calendar — Day view
- `calendar-week.html` — Calendar — Week view
- `new-appointment.html` — New / edit appointment
- `add-availability.html` — Add / edit availability
- `busy-block.html` — Add / edit busy block
- `out-of-office.html` — Out of office
- `performance.html` — Performance
- `sponsored.html` — Sponsored listings
- `providers.html` — Providers
- `provider-profile.html` — Provider profile
- `channels.html` — Booking channels
- `settings.html` — Settings — Practice details
- `settings-users.html` — Settings — Users
- `settings-locations.html` — Settings — Locations
- `settings-visit-reasons.html` — Settings — Visit reasons
- `settings-insurance.html` — Settings — Insurance
- `settings-billing.html` — Settings — Billing
- `settings-booking-link.html` — Settings — Booking link
- `settings-google.html` — Settings — Google Business Profile
- `settings-legal.html` — Settings — Legal
- `help.html` — Help & support

## Developer notes
Shared layout, CSS and UI logic are in assets/portal.css and assets/portal.js. In production implement role-based authorization, tenant isolation, server-validated scheduling and conflicts, audit trails, secure storage, consent and verified third-party integration. Availability preferences and practice profile drafts are demo controls, not published data. The calendar displays Eastern Time. No production data is transmitted.
