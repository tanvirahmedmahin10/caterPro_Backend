# CaterPro acceptance checklist

Phase 1 draft. Source is the 24-page Assignment-10_CAT_0015.pdf in Downloads, internal title Assignment-10_CAT_0015. The requested (1) copy was unavailable. Page numbers below refer to the reviewed copy. The pasted instructions narrow the stack and scope. See [open decisions](PROGRESS.md) before implementation.

## Public experience and identity (pp. 4–9)

- Responsive branded navigation includes Home, Catering Services, About Us, Contact, guest login/register or authenticated avatar dropdown, dashboard and logout. Footer includes logo, description, quick and important links, contact, social links including current X mark, copyright and newsletter UI only.
- Home needs catering photography, headline, description, exploration and partner CTAs, dynamic featured cards with loading/empty states and all-packages link, illustrated 3–4 step booking guide, popular category cards, benefits (verified partners, flexibility, transparent prices, easy management and secure payment), available customer testimonials, partner invitation, Motion, smooth scrolling and hover feedback.
- Available package cards show image, name, summary, category, unit price, minimum guests and details action. Show filtered count and reset controls. Details include full description, imagery, additional information, manager/business details, every food item's name, description, category and available image, plus booking action.
- Better Auth MongoDB registration requires name, unique email, validated password and profile information. Support Google sign-up/sign-in, password login, helpful safe feedback, persistent sessions and logout. Default CUSTOMER on both paths. Only ADMIN authorizes managers and promotes customers. Protect private pages and APIs.

## Role acceptance (pp. 9–17)

| Area | Required result |
| --- | --- |
| Customer overview | Total, pending, confirmed and completed counts, amount paid and recent bookings with statuses |
| Customer actions | Explore packages, request an event, list own package/date/guests/amount/both statuses, inspect frozen menu, location, instructions, unit price, progress and payment details, cancel pending, pay after completion, see payment history and review completed service (p. 3). Edit name, image, contact and basic profile |
| Manager overview | Own package count, booking requests, confirmed and completed counts, received revenue, successful transaction count and completed unpaid events |
| Manager actions | Own package CRUD with availability and embedded menu add/edit/remove. Preserve history on deletion. Inspect requests with customer, event type/date/location, guest count, package, menu and fixed totals. Accept/reject and advance upcoming, ongoing and completed events. Inspect own transaction details, customer, amount, method, status and outstanding amounts. Edit personal and business profile including name, description, phone, address and image |
| Admin overview | Customer, manager, package, booking and completed counts plus received revenue |
| Administration | List, inspect and authorize managers, toggle activity and inspect associated packages/bookings. Search customers by name/email, inspect and promote. Search/filter, inspect menus, edit, remove and control visibility across packages. Category CRUD with name, description and image/icon |
| Oversight | Search all bookings by customer name and filter by manager, event date and both statuses. Inspect details and handle reports/fraud under an approved policy. Inspect all transaction statuses and details including parties, method and amount. Track revenue and completed unpaid bookings |

## Non-negotiable workflows (pp. 2–3, 10–20)

- Validate event, contact, availability and guest minimum. Server calculates fixed unit price × guests. Only the owning manager accepts/rejects and advances confirmed events. See [state transitions](API_CONTRACT.md).
- SSLCommerz or Stripe, one full charge after COMPLETED. Persist unique attempts. Verify on server before PAID, prevent duplicate processing and successful charges. No manual payment, quotes, negotiation, advance or installments.
- Mandatory **CaterPro Assistant** chat takes event type, guest estimate, budget and preferences. Explain real packages, prices, included food combinations, services and booking/payment FAQs. Restrict suggestions to available records. Keep Gemini secret server-side. Show pending, failure and no-match states.
- Validate forms on both sides. Give success/failure toasts, acceptance/rejection and verified payment notices, dashboard progress, skeletons/spinners during fetch, auth, submit and payment. Handle API/server errors, unauthorized access and custom 404 with home recovery.

## Challenges (pp. 21–22)

1. Query the backend for name search, category and price bounds, both price orders and pagination together. Pagination is mandatory despite the earlier conditional wording.
2. Better Auth JWT on protected business requests, Express verification, current role and record ownership. Test forged payloads and direct API access.
3. MongoDB pipelines for role summaries, per-manager totals, monthly revenue, status distribution, popular packages, platform totals and completed unpaid bookings.

## Design and delivery (pp. 3–4, 20–24)

Original professional catering identity, consistent contrast, typography, spacing, buttons, logo, headings, radius and shadows. Use relevant high-quality imagery, equal images and cards, restrained motion and gradients. Full-width dashboards share responsive sidebar, header, profile, role navigation, charts, tables, cards, filters, empty/loading states and destructive confirmations. Test phones, tablets and desktops.

Each repo needs a README with name, purpose, live URL, features and npm dependencies. Keep secrets in environment configuration. Minimum 20 meaningful client and 12 server commits. Verify deployed landing, deep links, refresh without session loss, CORS, auth, authorization and payment without unexpected 404/504 errors. Submit live link, both GitHub links and evaluator admin credentials privately.

**Excluded (p. 24)** PDF quotations, email notifications, wishlist and event calendar. Also omit separate menu management, quotation flows, ratings, newsletter processing and unrequested extras.
