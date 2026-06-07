# Staging Deploy

## Intent

Stage the platform before any real telephony or campaign execution logic is enabled in production.

## Minimum Process

1. Verify fresh unit tests pass
2. Build all apps
3. Apply database migrations
4. Start staging services
5. Run health checks on web, API, and voice-gateway
6. Run smoke tests on primary navigation and API health

## Rollback

1. Revert to previous image or artifact set
2. Re-run health checks
3. Confirm queue workers are stable before resuming staged testing
