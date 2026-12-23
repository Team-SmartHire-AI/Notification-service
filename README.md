# Notification-service

## Run with Docker

With Docker Engine and Compose v2 installed, run these commands from the service directory.

```bash
docker compose up --build -d
docker compose logs notification-service
curl -i http://127.0.0.1:3000/favicon.ico
docker compose down
```

The existing favicon route returns HTTP 204 when the server is responding.
Set `NOTIFICATION_PORT` to change the host port. The container listens on port 3000.

## Continuous integration

GitHub Actions runs on every branch push and on pull requests targeting
`develop`, `master`, or `main`. Open feature PRs against `develop`, then promote
`develop` to `master` and `master` to `main` through pull requests.

The shared Common workflow installs dependencies, checks formatting, runs ESLint
and TypeScript checks, runs unit and API integration tests, builds the application,
and builds the Docker image. The image stays on the runner.

## Outgoing email

Copy the SMTP settings from `.env.example` into your local `.env`
and supply your provider's credentials and verified sender address.
Restart the service after changing settings. Port 587 uses STARTTLS by default.
Port 465 uses TLS immediately. Supply secrets at runtime in deployed environments.

With no SMTP settings, the container leaves `emailService` and `handleOtpEmail`
undefined. A partial configuration fails startup. Creating the transport
does not check credentials. An SMTP acceptance confirms submission only.

### Identity email event

Pass the validated payload to the OTP handler and await it.

```ts
const { handleOtpEmail } = createContainer();
if (!handleOtpEmail) throw new Error('SMTP settings required');
await handleOtpEmail({ to, otp, expiresAt });
```

Create the container once at startup. The proposed payload uses a single email
address, a 4–10 digit OTP string (to preserve leading zeros), and an ISO 8601
expiry with a time zone. The sender rejects expired events before submission
and displays the expiry in UTC. Never log the event, code, or rendered mail.

Identity owns code generation and verification. No signup route,
database, attempt counter, or resend policy is connected here yet.

### Shared sender

Use `emailService.sendEmail(to, 'otp', { otp, expiresAt })` for verification.
The interview template accepts `'interview'` with `{ role, interviewDate }`
where the date is YYYY-MM-DD. Both use the same plain-text and HTML layout.
No interview workflow triggers delivery. Unit tests mock the transport and
Playwright uses a temporary loopback SMTP server with synthetic data.
