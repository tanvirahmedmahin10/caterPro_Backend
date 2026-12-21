# Data design and field review

Booking, Category, and Package have local schemas and interfaces. Other rows are proposals inferred from the brief and PDF. Required means required for the relevant operation. No migration or backfill is authorized.

## Relationships and proposed constraints

- **User** belongs to Better Auth. Keep its native identity, unique email, name, image, verification, timestamps, accounts, sessions, verification records and JWT keys under adapter control. Never store another password or user model. Extend with server-controlled role (CUSTOMER default, MANAGER or ADMIN by promotion) and active boolean (true). Contact number is text. Manager business name, description, address, business image URL and contact number are profile strings, requiredness before publication pending. Keep role/activity out of public writes. Normalize the adapter's returned user ID to its canonical string in every application reference. Verify physical BSON mapping for joins with both login methods.
- **Category** has ObjectId, required trimmed name, description, HTTP(S) image URL, isActive (true by default), and created/updated timestamps. A case-insensitive unique index enforces name uniqueness. Deleting a category referenced by a package returns 409. Food categories are menu text, independent of catering categories.
- **Package** has ObjectId, immutable managerId string, categoryId ObjectId, trimmed name, description, one HTTP(S) image URL, positive integer pricePerPerson in minor units, integer minimumGuestCount ≥ 1, a nonempty embedded menuItems array, optional additionalInformation, and timestamps. Menu items require a name, description and category, with an optional image URL. Updating menuItems replaces and validates the whole array. isAvailable and isVisible default true. isFeatured defaults false. The owner controls availability and admins control visibility and featured status. Public queries require an active category and manager.
- **Payment** has ObjectId, required bookingId referencing Booking._id (ObjectId), unique server transactionId string, frozen amount integer, currency string, status default PENDING and timestamps. Provider reference unique when present, method text and verified paidAt date as available. Derive parties from booking. One booking can have failed attempts but at most one live checkout and one settlement. Reserve atomically, reuse the provider session on retry, reconcile unknown outcomes before replacing it. Retain original paidAt through refunds and enforce uniqueness per booking for settled records including refunded ones. Verify reference, amount, currency and provider outcome. Update attempt and booking together in a transaction, acknowledge repeated events without replaying effects. Never store card data.
- **Review** has ObjectId, unique bookingId ObjectId, customerId, packageId, customer name and optional profile image at submission, frozen package name, a whole-number rating from 1 to 5, a trimmed comment and createdAt. A customer can publish one review per owned `COMPLETED` and `PAID` booking. The public list exposes the review ID, customer name and image, rating and comment.
- No menu, event, quotation or analytics collections. Use history and payment records for dashboard notices. A durable unread inbox would require separate approval.

## Existing Booking audit

Compare src/modules/booking/booking.interface.ts and booking.model.ts. Preserve the distinction between MongoDB _id used by routes and the human bookingId.

| Existing fields | Current rules and planned handling |
| --- | --- |
| bookingId | Required unique string. Generate server-side and handle duplicate keys |
| customerId, managerId, packageId | Required indexed user strings and required Package ObjectId respectively. Derive parties from session and available package. Keep immutable after creation |
| eventName, eventType, eventLocation, contactNumber | Required strings, only name trimmed. Validate all, keep phone as text. Name and phone are stricter than the PDF examples |
| eventDate, guestCount | Required Date and integer ≥ 1. Also enforce future local event date and package minimum |
| specialInstructions | Optional string defaults to empty. Restrict length and trim |
| packageSnapshot | Required nested name, description, image and category strings, numeric minimumGuestCount and menuItems array. Copy category display name and complete embedded menu. Require nonempty array and positive integer minimum explicitly. Item fields mirror Package. Decide whether additionalInfo forms part of the agreement |
| pricePerPerson, totalAmount | Required numbers currently allow zero and fractions. Freeze server-derived values alongside snapshot. Avoid a second conflicting price inside it. Check safe integer product and existing units before migration |
| bookingStatus, paymentStatus | Both default PENDING. Enforce required enums including on updates. Booking transitions in contract. Payment uses PENDING, PAID, FAILED, REFUNDED. Booking payment state is a synchronized summary only |
| statusHistory | Array of required status and actor string, updatedAt defaults to now, optional note string. Set initial server entry and append atomically with every transition. Reject client history |
| rejectionReason, cancellationReason | Optional text only for matching transitions. Decide whether required |
| completedAt, paidAt | Optional dates set by completion and verified settlement respectively. No client writes |
| createdAt, updatedAt | Automatic timestamps. Version key disabled, so guard transitions with owner and expected prior state in the write predicate |

Package removal must leave bookings, reviews and financial history readable from frozen data without a live package join. Retain captured manager ownership. Never cascade deletes. Check existing data for missing snapshots, units and invalid references before any changes.

## Queries and reconciliation

Consider compound indexes on customerId or managerId with createdAt for recent lists, bookingStatus with paymentStatus for outstanding events, and package categoryId with pricePerPerson and _id for stable paging. Validate with explain plans before adding. Search names with bounded escaped queries. Scope before grouping. Resolve customer names through adapter-compatible IDs.

Group verified payments by paidAt month and captured manager, counting each settlement once. Aggregate bookings independently to avoid multiplying counts by attempts. Proposed awaiting payment means COMPLETED with PENDING or FAILED summary, including no attempt. Keep refunded separate until policy is settled. Group popularity by packageId and join only eligible packages for public results. Confirm reporting timezone, popularity basis and refund accounting.
