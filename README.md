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
