# SweetCraft Cakes

## Run locally

Requires Node.js 22.13 or newer. No npm dependencies are required.

1. Copy `.env.example` to `.env` and set a long, unique `ADMIN_API_KEY`.
2. Start the website with `npm start`.
3. Open `http://127.0.0.1:3000`.

The server creates `data/sweetcraft.sqlite` for customer and order records. Keep
the `data` directory private and backed up. The customized design and unsubmitted
cart remain in the customer's browser; actual orders are written to SQLite.

## Payment setup

Cash on delivery is available without payment credentials. eSewa and Khalti
remain disabled until their server-side credentials, `PUBLIC_BASE_URL`, and a
shop-approved `USD_TO_NPR_RATE` are configured. The site prices are in USD;
payment providers receive a server-calculated NPR amount. Confirm the conversion
rate and enable the provider account before accepting real payments.

Use the official [eSewa ePay documentation](https://developer.esewa.com.np/pages/Epay)
and [Khalti ePayment documentation](https://docs.khalti.com/khalti-epayment/)
for merchant onboarding and current sandbox/production account requirements.
For sandbox testing, set the official provider sandbox URLs in `.env`, use
sandbox credentials, and expose an HTTPS callback URL. The server verifies each
payment with the provider's status/lookup API before marking the order paid.
Browser redirects alone never confirm payment. Never place provider secrets or
the admin key in browser code.

The provider API flows are implemented but real payments have **not** been
configured or verified for this shop. Cash-on-delivery orders are persisted;
gateway readiness depends on valid provider account configuration and a tested
public callback deployment.

The server binds to loopback by default. For deployment, bind only as needed
behind a trusted HTTPS reverse proxy and set `PUBLIC_BASE_URL` to that public
HTTPS address.

## Shop order management

Open **Shop order management** on the order history page and enter the
server-side `ADMIN_API_KEY` to list orders and update their fulfilment status.
Do not expose the admin key to customers or commit it to source control.
