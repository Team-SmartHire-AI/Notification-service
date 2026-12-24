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

## Outgoing email

Copy the SMTP settings from `.env.example` into your local `.env`
and supply your provider's credentials and verified sender address.
Restart the service after changing settings. Port 587 uses STARTTLS by default.
Port 465 uses TLS immediately. Supply secrets at runtime in deployed environments.

With no SMTP settings, the container leaves `emailService` and `handleOtpEmail`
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
the URL private. The test publishes synthetic events on unique test resources,
checks consumer recovery and local SMTP capture, then removes those resources.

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
SMTP credentials. Remove the URL to disable the subscriber.

```dotenv
RABBITMQ_URL=amqp://notification_mq:URL_ENCODED_PASSWORD@127.0.0.1:5672
```

Run `npm run dev` and wait for `RabbitMQ OTP consumer ready`. HTTP can start
while AMQP reconnects. For containers on the shared `smarthire-network`, use
`rabbitmq:5672` and inject the URL and SMTP settings at runtime. The standalone
Compose file does not join that network or inject those secrets.

### 4. Identity publisher contract

| Setting                 | Value                          |
| ----------------------- | ------------------------------ |
| Durable direct exchange | `smarthire.identity`           |
| Exact routing key       | `identity.email.otp.requested` |
| Durable queue           | `notification.email.otp`       |
| Sanitized failure queue | `notification.email.otp.dead`  |

These names are proposed for Identity integration. Start the subscriber once
before publishing so the queue is bound. On an amqplib confirm channel, Identity
can publish the existing OTP without logging its value. Handle the channel's
`return` event for unroutable mandatory messages as well as publisher confirms.

```ts
await channel.assertExchange('smarthire.identity', 'direct', { durable: true });
channel.publish(
  'smarthire.identity',
  'identity.email.otp.requested',
  Buffer.from(JSON.stringify({ to, otp, expiresAt })),
  { persistent: true, mandatory: true, contentType: 'application/json' },
);
await channel.waitForConfirms();
```

The consumer allows five outstanding deliveries. SMTP 4xx replies and recognized temporary connection failures get two retries
after one and two seconds, with an expiry check before each attempt. Permanent and unknown errors skip retries. Invalid,
expired and failed deliveries produce a persistent reason and timestamp
only, retained for 24 hours. The original event is acknowledged after broker
confirmation of the report. Do not log or inspect raw live OTP messages.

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
