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
A separate job starts an isolated RabbitMQ broker and runs the OTP integration
test against a local SMTP server. No live email credentials are required.

## Delivery timeouts and shutdown

DNS lookup, TCP connection and SMTP greeting each have a five-second timeout.
Ten seconds of socket inactivity also ends an attempt. These are separate
limits. An active SMTP conversation can take longer.

On SIGTERM or SIGINT, the service stops accepting work and allows up to
90 seconds for pending deliveries, acknowledgements and cleanup. This covers
three attempts with 25 seconds of stalls each, three seconds of retry delays
and 12 seconds of headroom. It cannot guarantee completion. Compose waits
100 seconds before killing the container. Allow at least that long in other
deployments (for example, `docker stop -t 100`). Forced termination can
leave unacknowledged messages for RabbitMQ to redeliver.

## Startup and readiness

Set `NODE_ENV=production` in production. Startup fails without both a valid
`RABBITMQ_URL` and complete SMTP settings. Missing settings in development
or test allow HTTP-only work. SMTP alone permits direct email calls, but
queued OTP delivery requires both. Partial SMTP settings or RabbitMQ without
SMTP fail in every environment. The standalone Compose example defaults
to development. The production image defaults to production.

Use `GET /health` for liveness. HTTP 200 means the process responds. A broker
outage should not trigger repeated restarts. Use `GET /ready` to decide
whether the deployment can process OTP emails. HTTP 200 requires an active
subscription, SMTP verification and a successful MongoDB ping if configured.
Otherwise it returns 503, including during HTTP-only development. Checks
share an in-flight probe and cache SMTP and database results for 30 seconds.
Subscription state is checked every time. Allow time for SMTP on a cold check.
Readiness reports status only. It cannot guarantee inbox delivery or pause
an already running consumer.

```bash
curl -i http://localhost:3000/health
curl -i http://localhost:3000/ready
```

## Outgoing email

The SMTP transport is created in `src/config/smtp.ts`. EmailService uses
the injected transport. Each template lives under `src/templates/email`
and uses the shared layout in `layouts/base.layout.ts`. Add new typed DTOs
and register their renderers in `template.registry.ts`.

Copy the SMTP settings from `.env.example` into your local `.env`
and supply your provider's credentials and verified sender address.
Restart the service after changing settings. Port 587 uses STARTTLS by default.
Port 465 uses TLS immediately. Supply secrets at runtime in deployed environments.

In development or test with no SMTP or RabbitMQ settings, the container leaves `emailService` and `handleOtpEmail`
undefined. A partial configuration fails startup. Creating the transport
does not check credentials. An SMTP acceptance confirms submission only.

### Identity email event

The RabbitMQ consumer passes the decoded payload to this handler and awaits it.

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
OTP storage, attempt counter, or resend policy is connected here yet.

### Shared sender

Use `emailService.sendEmail(to, 'otp', { otp, expiresAt })` for verification.
The interview template accepts `'interview'` with `{ role, interviewDate }`
where the date is YYYY-MM-DD. Both use the same plain-text and HTML layout.
No interview workflow triggers delivery. Unit tests mock the transport and
Playwright uses a temporary loopback SMTP server with synthetic data.

## RabbitMQ local walkthrough

Identity publishes a request. RabbitMQ routes the message to a queue, where it
can wait while Notification is offline. Notification receives it, checks the
payload and deadline, then awaits SMTP acceptance before acknowledging it.
An acknowledgement tells RabbitMQ it may remove that delivery.

### 1. Prepare the broker

Use the [shared infrastructure](https://github.com/Team-SmartHire-AI/dev-infrastructure/tree/main/infrastructure)
checkout. In its `infrastructure/` directory, copy `.env.example` to `.env` if
needed and replace the development passwords. The Compose file may require
settings for the other services even when starting only RabbitMQ.

```bash
sudo docker compose up -d --wait rabbitmq
sudo bash scripts/provision-rabbitmq-user.sh notification_mq
sudo docker compose exec rabbitmq rabbitmqctl list_queues name messages_ready messages_unacknowledged consumers
```

The provisioning script prompts for a password and resets it if the user
already exists. Use the admin account only for the management dashboard at
http://127.0.0.1:15672. The AMQP service listens on port 5672.

### 2. Practice without real mail

With Node 22 and project dependencies installed, run this in Notification-service.
Use the dedicated user, URL-encode special characters in its password and keep
the URL private. Use a disposable virtual host named `notification-test` and a URL ending in
`/notification-test`. The test uses the application exchange, routing key and
queues. It deletes and recreates the OTP queue to exercise recovery, then
removes the topology. Never share this virtual host with a running service.
It captures email locally and checks failure IDs against real broker deliveries.

```bash
read -rs -p 'Test AMQP URL: ' RABBITMQ_TEST_URL
export RABBITMQ_TEST_URL
npm run test:integration -- tests/integration/rabbitmq.test.ts
unset RABBITMQ_TEST_URL
```

Without this test variable the broker test skips. It never reads the application
broker URL for publishing. No real SMTP credentials are needed for this test.

### 3. Enable the actual subscriber

Set the following in Notification-service's private `.env` and supply working
SMTP credentials. In development or tests, remove the URL to disable the subscriber.

```dotenv
RABBITMQ_URL=amqp://notification_mq:URL_ENCODED_PASSWORD@127.0.0.1:5672
```

Run `npm run dev` and wait for `RabbitMQ OTP consumer ready`. HTTP can start
while AMQP reconnects. For containers on the shared `smarthire-network`, use
`rabbitmq:5672` and inject the URL and SMTP settings at runtime. The standalone
Compose file does not join that network or inject those secrets.

### Deployment initialization

Before enabling traffic on a fresh broker, run `npm run rabbitmq:setup`
from the source checkout with dev dependencies installed. In the built
runtime image use `node dist/messaging/setup.js`. Require exit code zero.
The command runs independently of the consumer. It declares the durable
exchange, both queues and the binding. It does not consume messages.
Repeat after broker resets. The consumer also declares the route on reconnect.

Supply `RABBITMQ_URL` and the same broker's management API origin in
`RABBITMQ_MANAGEMENT_URL` (for example `http://127.0.0.1:15672` locally,
HTTPS remotely). Inject `RABBITMQ_ADMIN_USER` and `RABBITMQ_ADMIN_PASSWORD`
only into this setup job using a credential allowed to manage policies.
Keep these out of the running application. Queue declaration alone does
not install the policy. If a different policy applies, reconcile it first.

The `notification-otp-retention` policy limits queued OTP messages to
seven minutes (420000 ms) from enqueue, only on `notification.email.otp`.
An older message may expire immediately when the policy is installed.
This does not extend the OTP deadline. The consumer checks `expiresAt`
before every attempt. Broker-expired messages never reach the consumer
for failure reporting. The separate sanitized failure queue retains
reports for 24 hours.

### 4. Identity publisher contract

| Setting                 | Value                          |
| ----------------------- | ------------------------------ |
| Durable direct exchange | `smarthire.identity`           |
| Exact routing key       | `identity.email.otp.requested` |
| Durable queue           | `notification.email.otp`       |
| Sanitized failure queue | `notification.email.otp.dead`  |

These names are proposed for Identity integration. Run the queue setup below before publishing. On an amqplib confirm channel, Identity
can publish the existing OTP without logging its value. Handle the channel's
`return` event for unroutable mandatory messages as well as publisher confirms.

```ts
await channel.assertExchange('smarthire.identity', 'direct', { durable: true });
channel.publish(
  'smarthire.identity',
  'identity.email.otp.requested',
  Buffer.from(JSON.stringify({ eventId, to, otp, expiresAt, purpose })),
  { messageId: eventId, persistent: true, mandatory: true, contentType: 'application/json' },
);
await channel.waitForConfirms();
```

The consumer allows five outstanding deliveries. SMTP 4xx replies and recognized temporary connection failures get two retries
after one and two seconds, with an expiry check before each attempt. Permanent and unknown errors skip retries. Invalid,
expired and failed deliveries produce a report with `eventId`, `type` (the
application routing key), `reason` and `failedAt`, retained for 24 hours.
Use a stable opaque UUID per issuance for both the body ID and AMQP messageId.
The body ID takes priority. Malformed messages can still be traced by messageId.
If neither ID is usable, a fresh UUID correlates the log and report only, not
the original issuance or future redeliveries. Never embed an OTP or recipient
in an identifier. The optional purpose (for example `PASSWORD_RESET`) appears
in both email bodies. Omitting it preserves the signup email. The original event is acknowledged after broker
confirmation of the report. Each report has its own message ID and uses
mandatory routing. RabbitMQ returns an unroutable report before its confirm.
On a return or negative confirmation, the consumer leaves the original
unacknowledged and reconnects so RabbitMQ can redeliver it. Do not log or inspect raw live OTP messages.

### Future work for in-app notifications

Implement deduplication and delivery tracking with a dedicated delivery
table or MongoDB collection during the in-app notifications work. No such
records are stored today. Track acceptance, retries, failures and timestamps
without storing codes or email bodies.

A replacement code can arrive before a delayed older code. Both can be
within their time limits and have different event IDs. Deduplication cannot
detect this. Before sending or retrying, compare a trusted issuance version
for that recipient and purpose with the latest issuance, then skip stale
requests. Already accepted emails cannot be recalled.

Other planned improvements include a temporary MongoDB instance in CI
with `MONGODB_TEST_URI` so the database test cannot silently skip, capped
exponential backoff with randomized delays (jitter) to spread retries
during outages, and monitoring for SMTP acceptance, failures, expiry,
queue depth, reconnects and delivery latency. Keep secrets and recipient
addresses out of metrics. The current retry delays remain one and two seconds.

### Duplicate delivery and future requirements

RabbitMQ can deliver an event more than once. If SMTP accepts the email
and the consumer disconnects before RabbitMQ receives its acknowledgement,
the same event may send another email. A lost SMTP response can also cause
a retry after acceptance. SMTP acceptance does not guarantee inbox delivery.

The current consumer checks expiry on every attempt. It does not track
previous sends or know whether Identity has replaced a code.

Before enabling deduplication across replicas, implement these requirements together.

1. Identity assigns a stable `eventId` per OTP issuance. Reuse it for retries
   and assign a new ID for a user-requested resend. Agree on how to check
   the current issuance with Identity so superseded events can be rejected.
2. Notification atomically claims each ID using a unique MongoDB index.
   Record only the ID, delivery state and timestamps. Never persist the OTP
   or rendered email. Use an expiring lease to recover abandoned claims.
3. Record SMTP acceptance before acknowledging RabbitMQ. Acknowledge
   previously accepted IDs without sending again. Defer concurrent claims
   and retry known transient failures. Retain records through the replay
   window and remove them with a TTL index.
4. Test concurrent duplicates, crash recovery, expired and replaced codes,
   and intentional resends. Simulate a crash after SMTP acceptance but
   before recording it. MongoDB alone cannot resolve that outcome. Define
   whether to risk a duplicate or a missed send, or use a provider that
   honors an idempotency key across retries.

## MongoDB development connection

The service uses the official Node.js driver. With `MONGODB_URI` configured,
startup connects and pings the database before starting HTTP and RabbitMQ.
It tries up to four times with delays of 0.5, 1 and 2 seconds. Without a URI,
the service can run without persistence. Future repositories can receive
`container.db`. Shutdown drains the consumer before closing the MongoDB client.

In the shared `dev-infrastructure/infrastructure/.env`, select a free host
port. This workstation uses `MONGO_PORT=27018` because 27017 is occupied.
For first-time setup, run these commands from `dev-infrastructure/infrastructure`.

```bash
sudo docker compose up -d --wait mongo
sudo bash scripts/provision-mongo-db.sh notification_db notification_user
```

The provisioning script prompts for a password. Running it again **resets the
existing user's password**. Use a unique service password and URL-encode it
in the private Notification-service `.env`. Never use the root credentials.

```dotenv
MONGODB_URI=mongodb://notification_user:URL_ENCODED_PASSWORD@127.0.0.1:27018/notification_db?authSource=notification_db
```

For containers on the shared network use `mongo:27017` instead of the published
host address. Inject the URI at runtime. MongoDB creates collections on first
use. This setup does not store OTPs or create application collections.

To check database access, run the following in Notification-service with Node 22
and a development URI in the private `.env`. The test creates and drops only
its own randomly named collection. Without `MONGODB_TEST_URI` it skips.

```bash
MONGODB_TEST_URI="$(node --env-file=.env -p 'process.env.MONGODB_URI')" npm run test:integration -- tests/integration/mongodb.test.ts
```
