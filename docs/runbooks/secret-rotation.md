# Secret Rotation

## Purpose

Rotate OpenAI, Telnyx, and webhook secrets without leaving the platform in a partially configured state.

## Minimum Process

1. Add replacement secret in the target environment
2. Validate the secret before switching active usage
3. Confirm provider health after the switch
4. Confirm API and voice gateway health endpoints remain green
5. Remove superseded secret only after verification

## Audit Requirements

- Track who rotated the secret
- Track when the rotation happened
- Track which provider or integration was affected
