# BallotWatch Field

Expo + React Native field app for assigned polling agents. It provides password sign-in, assigned polling-unit lookup, result and incident entry, GPS capture, result-sheet photo capture/upload, encrypted offline queueing, and submission status.

## Run

1. Set `EXPO_PUBLIC_API_URL` to the HTTPS URL of the deployed BallotWatch server. For a local phone, use the development computer's LAN address; production builds reject non-HTTPS endpoints.
2. Run `npm ci` and `npx expo start --dev-client` from this folder. SQLCipher requires an EAS development build; it is not supported in Expo Go.
3. Build preview/installable packages with `eas build --profile preview --platform all`.

The local queue uses SQLCipher with its database key stored in the device Keychain/Keystore. From the repository root, run `npm run db:migrate:mobile` after creating the main tables with `npx drizzle-kit push --config drizzle.config.json`. Create a 32-byte key for `MOBILE_MFA_ENCRYPTION_KEY` and set it in the server secret store. Provision field-agent passwords with `npm run provision:field-agent -- agent@example.org`, supplying `BW_FIELD_AGENT_PASSWORD` through the operator's environment. The command prints an authenticator enrollment URI; give it to the agent through an approved secure channel. Uploads use short-lived signed URLs to a private Google Cloud Storage bucket; set `GCS_BUCKET` and Google Application Default Credentials on the server. Grant the server identity permission to sign upload URLs. Native app uploads do not use browser CORS; configure bucket CORS only if you also support web uploads.

Before a production store release, configure API hosting and rate limits, apply the database migration, set up Google Cloud service-account signing permissions, set the real `EXPO_PUBLIC_API_URL` in EAS production environment settings, provide EAS/Apple/Google signing accounts, and test Android/iOS builds on real devices.
