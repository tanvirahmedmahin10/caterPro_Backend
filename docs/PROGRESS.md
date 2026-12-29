# Phase 2 backend foundation

Express validates settings at startup, restricts CORS to the configured client and returns sanitized JSON errors. GET / reports API status. GET /api/v1/health checks MongoDB with a two-second ping timeout. Shutdown drains HTTP before disconnecting Mongoose.

## Current scope

- Authenticated customers can create pending bookings, and customers, managers and admins can retrieve bookings within their respective scopes. The server validates future Asia/Dhaka dates and guest counts, derives the total, and stores a frozen package snapshot. Startup initializes the existing unique bookingId index. Managers can accept, reject, and advance their bookings. Starting an event before its scheduled time is allowed for testing; completion and checkout still require the scheduled time to have arrived. Customers can cancel their own pending bookings. Status changes append history atomically, and completion records its timestamp. See the [field audit](DATABASE_DESIGN.md).
- Customers can pay for their own completed bookings through SSLCommerz sandbox checkout. Successful gateway notifications are verified server-side before the payment and booking are marked paid in a MongoDB transaction.
- Failed or cancelled sandbox checkouts update payment and booking status after an independent SSLCommerz query. Admins can verify a full sandbox refund already issued through SSLCommerz. A confirmed refund updates both records and retains the original payment time.
- Customers and managers have read-only payment history, and admins have a platform-wide transactions page. Managers and admins can also see verified revenue and completed bookings awaiting payment. Lists and details use the user's current role and booking ownership on the server.
- Customers can publish one rating and written review per completed and paid booking. The homepage shows up to six recent public testimonials.
- Dashboard analytics summaries are available through one role-scoped backend endpoint. Revenue uses verified settlements, and monthly totals use Asia/Dhaka time.
- All signed-in dashboards use `POST /api/v1/chats` for the CaterPro Assistant. Gemini answers from the customer FAQ and reads the current message plus up to eight earlier user messages for follow-ups. The server checks the public catalog against event type, guest estimate, budget and preferences. Recommendations include saved prices, menu combinations made from included dishes, the full menu, and service details. It also returns the customer's newest own booking reference and status, or the latest verified transaction ID for the actor's permitted bookings. Managers can see payments tied to their own bookings, and admins can see payments across CaterPro. Catalog, booking and payment results stay in CaterPro, and conversation context is held by the chat page.
- The frontend landing page links to login and public customer registration. Better Auth handles email/password and Google sign-in, cookie sessions, JWTs and logout. Password account email verification is pending.
- Role and activity checks protect the backend auth access endpoints. The first admin can be initialized from the backend terminal. Sign-in resolves the role on the server and opens the corresponding dashboard.
- Admins can use separate manager and customer directories to list accounts, search, inspect details, and change roles. They can also create managers and change manager activity. Deactivation revokes manager sessions and blocks sign-in.
- Customers, managers and admins can edit their own Better Auth profiles through the shared profile form. Only managers can edit the business information shown on their public package details.
- The Category API exposes active categories publicly and allows authenticated admins to create, update, delete, and retrieve inactive categories. Category names are unique regardless of capitalization, and referenced categories cannot be deleted.
- The Package API supports owner-scoped manager CRUD, admin moderation, and public reads filtered by publication and account/category activity. The public catalog supports name search, category and price filters, price sorting, and pagination. Package deletion leaves booking snapshots intact.

## Conflicts and approval register

| Decision | Recommended interpretation pending approval |
| --- | --- |
| Source and layout | Confirm the reviewed 24-page copy and supply any separate model notes. Keep both physical names, backend src/ and client app/ with the existing root alias |
| Quotes (pp. 2, 5, 7, 13, 17, 20) | Explicit fixed-price rules prevail. Use booking details, confirmation steps and acceptance notices in place of quotation references. No quote records or PDF |
| Manager onboarding (pp. 2, 5, 15) | Partner CTA leads to Contact. Admin creates a manager or assigns Manager to an existing customer. Bootstrap first admin via controlled one-time operator action. Decide how future bookings and active events will be handled when roles change |
| Availability | Propose Asia/Dhaka, future calendar dates, package toggle plus manager review for scheduling. Confirm lead time, same-day capacity, unavailable dates and whether progress requires event date |
| Profile and package content | Confirm required registration fields, business publication minimums, single image URL vs gallery/uploads, additional information in snapshot, event name/phone and mandatory rejection/cancellation reasons |
| Catalog | Block deletion of referenced categories and keep historical snapshots after package deletion. Admins can set featured status. Public popularity and category ranking are pending |
| Money | SSLCommerz sandbox checkout uses frozen BDT totals in minor units. Confirm refund rules and revenue netting |
| Notifications and issues | Use dashboard history plus refresh and toasts. Admins can record and resolve issues and place an active booking on a reversible hold with a private audit trail. The hold pauses manager status changes while preserving pending customer cancellation and the existing payment lifecycle |
| Access and deployment | Confirm whether to offer public assistant discovery, frontend/backend hostnames for cookies and OAuth, MongoDB transaction support and inactive manager package visibility. Propose hiding such packages and retaining historical reads for customers |
