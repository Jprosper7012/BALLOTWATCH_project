# BallotWatch Field

Expo and React Native field client for assigned polling agents. Supports MFA sign-in, assigned units, result and incident entry, GPS capture, result-sheet photos, encrypted offline queueing and submission status.

## Development

1. Set `EXPO_PUBLIC_API_URL` in `.env.local` to the HTTPS URL of the BallotWatch server. Development builds may use the computer's LAN address.
2. Run `npm ci` and `npm run typecheck` in this folder.
3. Build and install a development client with EAS, then run `npx expo start --dev-client`. SQLCipher requires a native development build and is not supported in Expo Go.
4. Build an internal preview with `eas build --profile preview --platform all`.

## Server preparation

Apply the reviewed database migrations to the intended environment first. The mobile migration requires an explicit `DATABASE_URL` and `npm run db:migrate:mobile -- --confirm` from the repository root. Review the target and verified backup before executing it. Never use a schema push against production without a reviewed migration and cutover plan.

Set a 32-byte hex `MOBILE_MFA_ENCRYPTION_KEY` in the server secret store. Provision field-agent credentials with `npm run provision:field-agent -- agent@example.org`, supplying `BW_FIELD_AGENT_PASSWORD` through the operator's environment. The command prints an authenticator enrollment URI. Share it through an approved secure channel.

Uploads use short-lived signed URLs to a private Google Cloud Storage bucket. Set `GCS_BUCKET` and Google Application Default Credentials on the server, and grant the server identity permission to sign URLs and access objects. Native uploads do not require browser CORS.

The queue uses SQLCipher with its key stored in the device Keychain or Keystore. The app refuses to open field entry if encrypted storage is unavailable. Sign-out offers to retain the encrypted queue or delete it. Retained records are available only after the same account signs in again.

Before production release, configure HTTPS hosting and rate limits, review migrations and backups, set the real API URL in EAS production settings, configure signing accounts and test Android and iOS builds on real devices. Test loss of connectivity and acknowledgement, session expiry, photo uploads and recovery of queued records.
