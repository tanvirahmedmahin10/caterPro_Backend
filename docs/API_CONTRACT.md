# Proposed HTTP contract

GET / returns API status. GET /api/v1/health returns 200 with data.status equal to ok after a MongoDB ping, or 503 when unavailable. Better Auth serves email signup, email login, session lookup and logout under /api/auth. Public signup assigns CUSTOMER server-side. Features marked implemented are available.

Business prefix /api/v1. All paths below are relative except Better Auth. Public means anonymous access to a safe projection. C = CUSTOMER, M = active MANAGER, A = ADMIN. Every protected operation requires verified identity and current authorization. Scope lists, counts, lookups and writes in the database. Never use a supplied actor ID as permission.

| Method and path | Access and constraints |
| --- | --- |
| GET/POST /api/auth/* (absolute) | Better Auth native contracts for password and Google sign-up/login, callback, session, logout, token and public JWKS. Session required for token. Disallow privileged profile fields on every auth path |
| GET /auth/me | Implemented. Requires a Better Auth bearer token and its matching session cookie. Returns id, name, email and current role. Invalid credentials return 401 and deactivated accounts return 403 |
| GET /auth/access/customer, GET /auth/access/manager, GET /auth/access/admin | Implemented. Use the same credentials as /auth/me. Returns 204 for an active account with the matching role, 403 for a different role or deactivated account, and 401 for invalid credentials |
| GET, PATCH /users/me | Active customers, managers and admins can view and edit their own profile. Email and role are read-only. Only managers can edit public business fields |
| GET /users | Implemented. A only. Lists accounts with profile details, paginated by email. Optional `role` filters by role and `search` matches name or email |
| PATCH /users/role | Implemented. A only. Updates an existing account by exact email to CUSTOMER, MANAGER, or ADMIN. Admins cannot change their own role |
| POST /users/managers | Implemented. A only. Creates an active manager with name, email, phone number and initial password |
| PATCH /users/managers/:id/activity | Implemented. A only. Accepts boolean `active`. Deactivation revokes sessions and blocks sign-in |
| GET /categories | Implemented. Public active categories. Paginated with `page` and `limit`. `includeInactive=true` requires A |
| GET /categories/options | Category dropdown options with `_id`, `name`, and `isActive`. Public active categories. `includeInactive=true` requires A |
| GET /categories/:id | Implemented. Public active category details. `includeInactive=true` requires A |
| POST /categories | Implemented. A only. Requires `name`, `description`, and an HTTP(S) `image` URL. `isActive` defaults to true |
| PATCH /categories/:id | Implemented. A only. Accepts a nonempty subset of `name`, `description`, `image`, and `isActive` |
| DELETE /categories/:id | Implemented. A only. Deletes an unreferenced category. Returns 409 when a package uses the category |
| GET /packages | Implemented. Public packages must be visible and available, with an active category and active manager. Supports name search, category and price filters, optional positive integer `guestCount` (package minimum at or below this count), price ordering, and pagination |
| GET /packages/:id | Implemented. Applies the same public eligibility rules |
| GET /management/packages, GET /management/packages/:id | Implemented. M retrieves own packages, A all. Includes hidden and unavailable packages |
| POST /packages | Implemented. M only. Assigns `managerId` from the verified session and validates the active category and embedded menu |
| PATCH /packages/:id | Implemented. M own or A any. M controls `isAvailable`. A controls `isVisible` and `isFeatured`. Ownership is immutable |
| DELETE /packages/:id | Implemented. M own or A any. Returns 200 and preserves booking snapshots |
| POST /bookings | Implemented. C only. Accepts packageId, eventName, eventType, eventDate, eventLocation, guestCount, contactNumber and optional specialInstructions |
| GET /bookings, GET /bookings/:id | Implemented. C own, M captured manager, A all. Admin list supports customer name, manager, event date, booking status and payment status |
| PATCH /bookings/:id/status | Implemented. C can cancel their own pending bookings. M can accept, reject, or advance their assigned bookings through the stages below |
| PATCH /bookings/:id/issue | Implemented. Admin only. Record and resolve a report on the booking with an audit trail |
| POST /bookings/:id/payments | Implemented. C own completed, unpaid booking. Reserve or reuse an SSLCommerz sandbox checkout and return `data.checkoutUrl`. No amount input |
| POST /payments/sslcommerz/{success,fail,cancel,ipn} | SSLCommerz form callbacks. The server validates successful payments and independently queries failed or cancelled checkouts before changing payment status |
| GET /payments | C own, M related bookings, A all. Optional `status`, `bookingId` (Mongo ID), and one-based `page`. Returns `data.payments`, `total`, `page`, and `pageSize` (20). Records include the transaction ID, saved amount in BDT minor units, status, dates, booking reference, package and recorded method. Managers see customer names. Admins see both customer and manager names |
| GET /payments/:id | Same role scopes as the list. Looks up a saved payment by Mongo ID. Missing or out-of-scope records return 404 |
| GET /payments/awaiting | M related bookings, A all. Lists completed bookings with a pending or failed payment status. Optional `page`. Returns `data.bookings`, paging, outstanding count and amount (`total`, `totalAwaiting`) and verified revenue (`totalReceived`) |
| POST /payments/:id/refund-status | A only, sandbox only. Checks an existing SSLCommerz refund using `refundReference`. When the status response omits the amount, new references require `portalAmountMinor` from the merchant portal. Returns `PAID` with `refundStatus` while processing or after cancellation, or `REFUNDED` after full refund confirmation |
| POST /bookings/:id/reviews | Implemented. C own completed and paid booking. One review per booking |
| GET /reviews | Implemented. Latest six published testimonials. Public |
| GET /analytics/overview | Implemented. C self, M own, A platform. Returns metrics for the role in the authenticated session |
| POST /chats | Implemented for active C, M, A. Accepts JSON `{ "text": "...", "history": ["..."] }`. `history` is optional and accepts up to eight earlier user messages in chronological order. Each message must have 1 to 4000 characters after trimming. Returns `{ "message": "..." }` with an FAQ answer, catalog recommendation with menu suggestions, or permitted lookup. C can retrieve the newest own booking reference and current status. C own, M related booking, A all can retrieve the latest verified payment transaction ID, ordered by `paidAt`. Gemini receives the current question, earlier user messages, FAQ, and tool definitions. The server scopes and formats catalog and lookup results within CaterPro. Returns 400 for invalid input, 502 for a failed or empty Gemini reply or invalid tool call, and 503 when Gemini is unconfigured |

The assistant uses the same catalog eligibility rules as `GET /packages`. It matches the requested event type and preferences against published category, package, and menu text, checks the package minimum against the guest estimate, and applies the BDT budget as a total or per-guest ceiling. A total budget requires the guest count. It returns up to three matching packages in price order, with links, real per-guest prices and calculated totals, published menus, and listed services or details. Zero matches returns a chat message. Catalog availability is the package's published availability flag. Event-date availability is handled through booking requests.

## Query and response rules

Public package and category pagination default to page 1 and limit 12, with maximum limit 100. Reject invalid IDs, dates, ranges, sort keys and unexpected body fields.

GET /packages accepts optional `search` (case-insensitive substring of the package name), `categoryId`, `guestCount` (positive integer, filters on `minimumGuestCount <= guestCount`), inclusive `minPrice` and `maxPrice` (nonnegative integers in the same minor units as `pricePerPerson`), `isFeatured` (`true` or `false`), and `sort=priceAsc`, `sort=priceDesc`, or `sort=newest`. Pagination uses `page` and `limit`. The default order is `_id` ascending. The homepage uses `isFeatured=true&sort=newest&limit=6` to show only public packages featured by an admin. The newest sort uses descending ObjectId order, which includes directly imported packages without timestamps. Equal prices are ordered by `_id` ascending. The response keeps the package array in `data` and reports `meta.page`, `meta.limit`, `meta.total`, and `meta.totalPages`. The total counts public packages matching all filters before pagination.

### Google sign-in

Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_KEY` (the OAuth client secret) on the backend. Add `BETTER_AUTH_URL` followed by `/api/auth/callback/google` to the Google OAuth web client's authorized redirect URIs. Restart the backend, select **Continue with Google** on login or registration, and confirm that a new Google account lands in the customer dashboard. Existing password accounts keep their sign-in method because Google accounts are never automatically linked by email. Google customers can add a phone number from their profile.

### Category requests in Postman

Set `baseUrl` to `http://localhost:8000`. For admin requests, send `POST {{baseUrl}}/api/auth/sign-in/email` with your admin email and password as JSON. Keep the session cookie in Postman's cookie jar, request `GET {{baseUrl}}/api/auth/token`, and set `adminToken` to its `token`. Send `Authorization: Bearer {{adminToken}}` with admin requests. For local sign-in use the configured frontend origin, such as `http://localhost:3000`.

| Method | URL | JSON body |
| --- | --- | --- |
| POST | `{{baseUrl}}/api/v1/categories` | `{"name":"Wedding Catering","description":"Menus for wedding receptions.","image":"https://example.com/wedding.jpg"}` |
| GET | `{{baseUrl}}/api/v1/categories?page=1&limit=12` | |
| GET | `{{baseUrl}}/api/v1/categories/{{categoryId}}` | |
| PATCH | `{{baseUrl}}/api/v1/categories/{{categoryId}}` | `{"isActive":false}` |
| GET | `{{baseUrl}}/api/v1/categories/{{categoryId}}?includeInactive=true` | |
| DELETE | `{{baseUrl}}/api/v1/categories/{{categoryId}}` | |

Set `categoryId` from `data._id` in the create response. The paginated list returns `data.categories`, `data.total`, `data.page`, and `data.limit`. The options endpoint returns an array in `data`. A duplicate name returns 409, even if the capitalization differs. Public lookups return 404 after deactivation. Admins can still read those records with `includeInactive=true`.

### Package requests in Postman

Use the sign-in and `/api/auth/token` flow above for manager and admin requests. The bearer token must match its session cookie. Replace `categoryId` below with an active category ID and save the create response's `data._id` as `packageId`.

Send `POST {{baseUrl}}/api/v1/packages` as a manager with `Content-Type: application/json`.

```json
{
  "name": "Evening Buffet",
  "description": "Buffet dinner service for private events.",
  "categoryId": "507f1f77bcf86cd799439011",
  "image": "https://example.com/buffet.jpg",
  "pricePerPerson": 50000,
  "minimumGuestCount": 25,
  "menuItems": [
    { "name": "Vegetable pilaf", "description": "Rice with seasonal vegetables", "category": "Main" }
  ],
  "additionalInformation": "Includes buffet serving equipment."
}
```

| Method | URL after `{{baseUrl}}/api/v1` | Credentials and body |
| --- | --- | --- |
| GET | `/packages` | Public |
| GET | `/packages/{{packageId}}` | Public |
| GET | `/management/packages` | Manager or admin |
| GET | `/management/packages/{{packageId}}` | Owning manager or admin |
| PATCH | `/packages/{{packageId}}` | Owning manager with `{"isAvailable":false}` |
| PATCH | `/packages/{{packageId}}` | Admin with `{"isVisible":false,"isFeatured":true}` |
| DELETE | `/packages/{{packageId}}` | Owning manager or admin |

List endpoints return arrays in `data`. The public list also returns pagination in `meta`. Out-of-scope manager access to a package ID returns 404. Role restrictions return 403. Invalid bodies or assigning an inactive category return 400.

The management list also accepts optional `search` (case-insensitive package name), `categoryId`, and `isVisible` (`true` or `false`). Combine them as needed, for example `/management/packages?search=buffet&categoryId={{categoryId}}&isVisible=false`. Filters apply within the caller's existing package scope. Admins can also filter by `managerId`.

Public package details include `manager.name` and any saved `businessName`, `businessDescription`, `businessAddress`, `businessImage`, and `businessPhone` under `manager`. Personal contact fields are excluded.

For profile editing, send the Better Auth session cookie and bearer token to `GET /api/v1/users/me` or `PATCH /api/v1/users/me`. Patch a nonempty subset of `name`, `phoneNumber`, and `image`. Managers can also send the five business fields above. Empty image and business fields clear the saved value. Identity, email, role and activity are rejected as update fields.

Public search examples in Postman use no authorization header.

| URL after `{{baseUrl}}/api/v1` | What it tests |
| --- | --- |
| `/packages?search=buffet` | Case-insensitive name search |
| `/packages?categoryId={{categoryId}}&minPrice=30000&maxPrice=80000&sort=priceAsc&page=1&limit=6` | Category and price range together, cheapest first |
| `/packages?search=wedding&sort=priceDesc&page=2&limit=6` | Search with price descending and a second page |
| `/packages?minPrice=80000&maxPrice=30000` | Inverted range returns 400 |

Business success returns {success, message, data, meta?} with {page, limit, total, totalPages} for lists. Use 200 reads/updates, 201 creation, 204 empty deletion. Errors return {success:false, message, errors?} with safe field messages. Use 400 invalid input, 401 invalid identity, 403 forbidden role, 404 missing or inaccessible resource, 409 state or uniqueness conflict, 502 upstream failure and 500 unexpected failure. Native auth and gateway acknowledgements retain provider formats.

### Booking requests in Postman

Sign in with `POST /api/auth/sign-in/email` and retain the Better Auth session cookie. With that cookie, call `GET /api/auth/token`. Send both the retained cookie and `Authorization: Bearer {{token}}` on each booking request.

Send `POST {{baseUrl}}/api/v1/bookings` as a customer with an eligible `packageId` from the public catalog. Use a future calendar date and time in Asia/Dhaka in `YYYY-MM-DDTHH:mm` format. Date-only `YYYY-MM-DD` requests are also accepted and stored as midnight in Dhaka.

```json
{
  "packageId": "{{packageId}}",
  "eventName": "Family wedding",
  "eventType": "Wedding",
  "eventDate": "2027-06-15T18:30",
  "eventLocation": "Dhaka",
  "guestCount": 100,
  "contactNumber": "01700123456",
  "specialInstructions": "Please include a vegetarian table."
}
```

Creation returns 201. The server captures the package and category details, manager, unit price, total in BDT minor units, and initial pending statuses. A hidden or unavailable package returns 404, as does a package linked to an inactive category or manager. A count below the package minimum or an invalid event returns 400.

Use `GET {{baseUrl}}/api/v1/bookings` to see the current account's permitted list, newest first. Use `GET {{baseUrl}}/api/v1/bookings/{{bookingMongoId}}` for one booking. Set `bookingMongoId` from the create response's `data._id`. The separate `bookingId` is the customer-facing reference. An out-of-scope booking returns 404.

Manager booking lists include `customerName` when the account is available, alongside the saved booking contact number.

Admin booking lists include the customer and manager names when available. Combine filters in the list endpoint, for example `GET /api/v1/bookings?customerName=amina&managerId={{managerId}}&eventDate=2027-06-15&bookingStatus=PENDING&paymentStatus=PENDING`. Name search is case-insensitive and event dates cover the calendar day in Asia/Dhaka.

Admins can record a report received through support with `PATCH /api/v1/bookings/{{bookingMongoId}}/issue` and `{"action":"REPORT","note":"Customer reported a duplicate request"}`. To resolve it, send `{"action":"RESOLVE","issueId":"{{issueId}}","note":"Verified with the customer"}` using the issue's `_id` from the response. One report can be open per booking. Resolved reports remain in the admin-only history, with the responsible admin and timestamps. Issue actions do not change the booking status, payment status or price.

Admins can also send `{"action":"HOLD","note":"Investigating duplicate requests"}` or `{"action":"RELEASE","note":"Customer verified the request"}` to the same endpoint. A hold pauses manager status changes from Pending, Confirmed, Preparation, or In Progress. Customers can still cancel their pending bookings. Completed bookings cannot be placed on hold. The hold flag is visible to the affected customer and manager, while reasons and recorded actions are returned only to admins. Use `moderationHeld=true` or `moderationHeld=false` to filter the admin booking list.

Send `PATCH {{baseUrl}}/api/v1/bookings/{{bookingMongoId}}/status` with the same session cookie and bearer token. Each successful update returns 200 with the updated booking.

| Account | Current status | JSON body |
| --- | --- | --- |
| Assigned manager | PENDING | `{"status":"CONFIRMED"}` |
| Assigned manager | PENDING | `{"status":"REJECTED","reason":"The venue is outside our service area"}` |
| Owning customer | PENDING | `{"status":"CANCELLED","reason":"Our plans changed"}` |
| Assigned manager | CONFIRMED | `{"status":"PREPARATION"}` |
| Assigned manager | PREPARATION | `{"status":"IN_PROGRESS"}` |
| Assigned manager | IN_PROGRESS | `{"status":"COMPLETED"}` |

The optional `reason` is accepted only for rejection or cancellation. A status request with extra fields returns 400. A disallowed role returns 403, an out-of-scope booking returns 404, and a transition from the wrong current state returns 409. Completion records `completedAt` and leaves the payment status pending.

### SSLCommerz sandbox checkout

Set `SSLCOMMERZ_IS_SANDBOX=true`, `SSLCOMMERZ_STORE_ID` and `SSLCOMMERZ_STORE_PASSWORD` in the backend environment. Restart the backend. The success, failure and cancellation return URLs default to `/api/v1/payments/sslcommerz/{success,fail,cancel}` on `BETTER_AUTH_URL`. Set explicit return URLs if the API uses a different public origin.

For a completed unpaid booking, send `POST /api/v1/bookings/{{bookingMongoId}}/payments` with the customer's session cookie and bearer token. Omit the request body. The server reserves a pending Payment with the frozen total in minor units, sends its exact BDT decimal equivalent to SSLCommerz, and returns the hosted URL. Repeated requests reuse a saved checkout URL. A definite initialization rejection allows a later attempt. A retry may replace an incomplete initialization after 60 seconds only if neither a checkout URL nor a session key was saved. Saved checkout sessions are reused. Managers may start an event before its scheduled time for testing. Checkout and the Completed transition require the scheduled event time to have arrived.

Payment history uses saved attempts, including failed attempts, and joins bookings to enforce ownership. Outstanding balances use completed unpaid bookings even when checkout has never started. Successful settlements save the gateway method label when available. Older records may omit it. History responses exclude checkout URLs, session keys, validation IDs and card numbers.

Failed or cancelled browser returns and failure IPNs are prompts to check SSLCommerz. CaterPro records `FAILED` on the payment and completed booking only after the merchant query confirms a matching terminal failure, cancellation or expiry. A conflicting or inconclusive result leaves the payment pending. A previously failed attempt remains in history when checkout is retried.

To test refund verification, use an already refunded synthetic sandbox payment in a separate MongoDB database. Call `POST /api/v1/payments/:id/refund-status` with the Payment document ID, an admin session cookie and bearer token, and a JSON body such as `{"refundReference":"sslcommerz-reference","portalAmountMinor":10000}`. Use the reference and amount from the SSLCommerz merchant portal. Previously tracked full refunds can be checked with their stored reference and amount evidence. Verify that the payment and booking become `REFUNDED` only after SSLCommerz confirms the completed refund and both transaction IDs match. The original `paidAt` is retained.

For a successful browser return or IPN, the server looks up the saved transaction and uses the SSLCommerz Order Validation API to verify the status, validation ID, transaction ID, amount, BDT currency and low risk. It sets the payment and completed booking to `PAID` in one MongoDB transaction, which requires a replica set or sharded cluster. Repeated verified notifications are safe. Set `SSLCOMMERZ_IPN_URL` to the API’s publicly reachable `/api/v1/payments/sslcommerz/ipn` for server-to-server notifications.

Browser returns redirect to `/payments/success?paymentId=<id>` after verification and settlement. The frontend checks the signed-in customer’s payment detail for `verified: true` before displaying success. Other returns use `/payments/pending` if verification is unconfirmed, or `/payments/failed` or `/payments/cancelled` for the corresponding outcome. Failed, cancelled and unverified notifications leave the saved payment state unchanged. My Bookings shows the status returned by the Booking API.

## Customer reviews

Send `POST /api/v1/bookings/{{bookingMongoId}}/reviews` with the customer's session cookie and bearer token and `{"rating":5,"comment":"Great service!"}`. Ratings are whole numbers from 1 to 5 and comments must contain 1–1000 characters after trimming. Publishing makes the name, profile image, rating and comment public. The backend reads customer and package information from the session and booking. A completed and paid booking accepts one review. A duplicate or ineligible submission returns 409. Customer booking lists include `hasReview`.

`GET /api/v1/reviews` returns up to six reviews, newest first, with only the review ID, customer name, optional profile image, rating and comment.

## Dashboard analytics

Call `GET /api/v1/analytics/overview` with the session cookie and bearer token. No request body or scope parameters are needed. The current role and account determine which metrics are returned.

The customer response includes up to five `bookingNotifications` from that customer's booking history, newest first. Each notification includes the booking `_id`, `eventName`, `status` (`CONFIRMED` or `REJECTED`), `updatedAt`, and the manager's `note` when present.

| Role | Response fields in `data` |
| --- | --- |
| Customer | `currency`, `totalBookings`, `pendingRequests`, `confirmedBookings`, `completedEvents`, `totalAmountPaid`, `recentBookings` |
| Manager | `currency`, `totalPackages`, `totalBookings` (booking requests), `confirmedBookings`, `completedEvents`, `completedAwaitingPayment`, `totalRevenueReceived`, `successfulTransactions`, `monthlyRevenue`, `bookingStatusDistribution`, `popularPackages` |
| Admin | `currency`, `totalCustomers`, `totalManagers`, `totalPackages`, `totalBookings`, `completedEvents`, `completedAwaitingPayment`, `totalRevenueReceived`, `bookingsByManager`, `monthlyRevenue` (platform-wide), `bookingStatusDistribution`, `popularPackages` |

Amounts are in BDT minor units. Received revenue and transaction counts use `PAID` Payment records with a gateway validation ID and `paidAt` date, joined to their bookings. Monthly entries contain `{month, amount}` and cover months with verified payments, in Asia/Dhaka time and chronological order. A booking's saved `PAID` status alone adds no revenue.

Customer booking list, detail and overview responses include `paymentRecordMissing: true` when a booking has a saved `PAID` status and its verified Payment record is missing. The customer sees **Payment record missing**. The saved status continues to prevent another checkout.

Confirmed counts use current `CONFIRMED` status. Awaiting payment counts `COMPLETED` bookings whose payment status is `PENDING` or `FAILED`. Recent bookings are the five newest customer requests. Popular packages are the top five by total booking requests across all statuses, using saved package names so historical bookings still count after package removal. Per-manager totals include current manager accounts with zero bookings or inactive status. Empty counts are zero and empty series are arrays.

## State and financial invariants

- Create PENDING from an eligible package. Freeze unit price, guest count, product, ownership and menu on the server. Example from p. 11 gives 500 BDT × 100 = 50,000 BDT.
- C can move PENDING → CANCELLED. M can move PENDING → REJECTED or PENDING → CONFIRMED → PREPARATION → IN_PROGRESS → COMPLETED, one edge per request. All other edges denied. Guard current state atomically and append history in the same write.
- Payment PENDING is independent of booking progress. A failed attempt may be retried after reconciliation. Only authenticated provider evidence permits PAID or REFUNDED. See [settlement constraints](DATABASE_DESIGN.md). Never infer success from redirect, client payload or manager input.
