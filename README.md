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

With no SMTP settings, `createContainer().emailService` is undefined. A partial
configuration fails startup. When configured, call `emailService.sendEmail`
with `to`, `subject`, `text` and optional `html`. The unit tests use no external
SMTP server. Creating the transport does not verify provider credentials.
