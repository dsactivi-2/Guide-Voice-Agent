# Telnyx Operations

## Purpose

Operate Telnyx as the primary telephony provider for VoiceSales OS.

## Minimum Controls

1. Store and validate `TELNYX_API_KEY`
2. Track Telnyx connection IDs per environment
3. Assign outbound voice profiles explicitly
4. Set channel and spend limits before enabling real dialing
5. Record provider health status before campaign launch

## Before Any Campaign Goes Live

1. Confirm the correct connection is active
2. Confirm the outbound voice profile matches the project
3. Confirm the default caller ID is assigned
4. Confirm spend limits are appropriate
5. Confirm event delivery reaches the voice gateway
