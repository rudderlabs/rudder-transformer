# Zendesk Destination

Implementation in **TypeScript/JavaScript** (`transform.ts`, `util.js`, `config.js`)

## Overview

The Zendesk destination creates and updates Zendesk Support users (identify), organizations and organization memberships (group), and sends custom user events through the Zendesk Events API (track). Most Zendesk API calls happen during transformation, not at delivery. See [Intermediate Calls](#intermediate-calls).

## Configuration

Source: `rudder-integrations-config/src/configurations/destinations/zendesk/` (`schema.json`, `ui-config.json`).

### Required Settings

Version 1 retains `email`, `apiToken` (secret) and `domain` (Zendesk subdomain) for Basic authentication. Version 2 instead requires `rudderAccountId` linking a `DESTINATION_ZENDESK_OAUTH` delivery account; that account's `options.subdomain` provides the hostname. Version 2 must not include `email`, `apiToken`, or `domain` in destination Config. The v1 API token stays in the destination definition's `secretKeys` until v1 retires.

### Optional Settings

| Config key                    | UI label                                 | Default  | Behaviour in code                                                                                                                                                   |
| ----------------------------- | ---------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sourceName`                  | Source Name                              | `Rudder` | `source` of track events. The value `zendesk` (any case) is rejected with a `ConfigurationError`                                                                    |
| `createUsersAsVerified`       | Create users as verified                 | `false`  | Sets `user.verified: true` on created/updated users and `verified` on primary email identity updates                                                                |
| `sendGroupCallsWithoutUserId` | Send Group Calls without User ID         | `false`  | Group calls with no `userId` only create/update the organization (no membership)                                                                                    |
| `removeUsersFromOrganization` | Enable Removing Users from Organizations | `false`  | Identify with `traits.company.remove` and `traits.company.id` deletes the user's organization membership                                                            |
| `searchByExternalId`          | Update user's primary email              | `false`  | Identify replaces the user's primary email with `traits.email` (via the User Identities API). The key name is historical: it does not change how users are searched |

Consent keys (`oneTrustCookieCategories`, `ketchConsentPurposes`, `consentManagement`) are handled by the platform, not by this code.

## Authentication

### Integration-major authentication contract

- **v1 (`destination.version` absent, 0, or 1):** `Config.email`, `Config.apiToken`, and `Config.domain` produce `https://{domain}.zendesk.com/api/v2/` and `Authorization: Basic base64({email}/token:{apiToken})`. This path is unchanged for existing customers.
- **v2 (`destination.version >= 2`):** `Config.rudderAccountId` selects the `DESTINATION_ZENDESK_OAUTH` delivery account. The transformer reads `destination.deliveryAccount.options.subdomain` (one DNS label, never a full URL) and the refreshed `metadata.secret.accessToken` injected into router events, then sends `Authorization: Bearer {accessToken}` to `https://{subdomain}.zendesk.com/api/v2/`. Missing/invalid accounts and subdomains fail configuration validation; missing tokens signal `REFRESH_TOKEN` without a Basic fallback. V2 HTTP 401 responses from intermediate and final requests likewise signal a token refresh; v1 errors retain their original handling.
- v2 requires router delivery. `/routerTransform` spreads the OAuth secret into event metadata; the processor route does **not** inject it. This transformer rejects v2 processor calls even if a caller supplies a token. Before release, confirm the control plane routes v2 only through router and verify linked-account/token propagation and refresh with a real Zendesk account.
- Final requests carry Zendesk Marketplace headers from `config.js` (`X-Zendesk-Marketplace-Name: RudderStack`, `X-Zendesk-Marketplace-Organization-Id: 3339`, `X-Zendesk-Marketplace-App-Id: 263241`). V2 intermediate calls also send them; v1 intermediate calls remain unchanged.

### What Zendesk now says

Zendesk is removing API tokens and requires third-party integrations to use OAuth:

| Date             | Change                                                                                                                                                                                                                                                                                                   | Source                                                                                                                                                                                                                                                                                                 |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Aug 12, 2025     | Third-party apps, integrations and bots must not use a customer's API token or the customer's own OAuth client. Multi-customer integrations must go through the Marketplace, use a **global OAuth client** and send the Marketplace headers. Integrations on API tokens or basic auth must move to OAuth | [Developer update: Enhanced security guidelines for third-party apps, integrations, and bots](https://support.zendesk.com/hc/en-us/articles/9590471542170-Developer-update-Enhanced-security-guidelines-for-third-party-apps-integrations-and-bots)                                                    |
| Jan 31, 2026     | Third-party developers must adopt the OAuth refresh-token flow (enforced for global OAuth clients from Feb 2, 2026, per the developer changelog). Access tokens default to a 30-minute TTL and refresh tokens to 30 days                                                                                 | [OAuth refresh token and token expirations](https://support.zendesk.com/hc/en-us/articles/9182123625370-Announcing-support-for-OAuth-refresh-token-grant-type-and-OAuth-access-and-refresh-token-expirations), [Developer changelog](https://developer.zendesk.com/api-reference/changelog/changelog/) |
| Jan 12, 2026     | Email + **password** basic auth for the API removed. This does not apply to `email/token` basic auth, which this destination uses                                                                                                                                                                        | [Deprecation of password access for APIs](https://support.zendesk.com/hc/en-us/articles/9941874259354-Deprecation-of-password-access-for-APIs)                                                                                                                                                         |
| Jun 1, 2026      | API token removal announced for Support APIs (Ticketing, Help Center, Voice)                                                                                                                                                                                                                             | [Announcing the removal of API tokens as an authentication method for API requests](https://support.zendesk.com/hc/en-us/articles/10851263566234-Announcing-the-removal-of-API-tokens-as-an-authentication-method-for-API-requests)                                                                    |
| Jul 28, 2026     | Phase 1: tokens unused for 30 days are auto-deactivated, then deleted after 60 more days. Accounts created on or after this date cannot create or use API tokens                                                                                                                                         | Same article                                                                                                                                                                                                                                                                                           |
| Oct 27, 2026     | Phase 2: no new API tokens can be created (UI or API). Existing active tokens keep working                                                                                                                                                                                                               | Same article                                                                                                                                                                                                                                                                                           |
| **Apr 30, 2027** | Phase 3: all remaining API tokens are permanently deactivated. "There is no opt-out or extension beyond April 30, 2027"                                                                                                                                                                                  | Same article                                                                                                                                                                                                                                                                                           |

Zendesk's [Security and authentication](https://developer.zendesk.com/api-reference/introduction/security-and-auth/) reference now labels the API token section "API token (deprecated)" and says apps distributed to multiple customers must use global OAuth tokens (`Authorization: Bearer {access_token}`).

### Impact

- The v1 API-token path conflicts with the Aug 12, 2025 third-party policy: it uses customer API tokens while identifying itself as a Marketplace app.
- New Zendesk accounts (created on or after Jul 28, 2026) cannot use the v1 API-token path. From Oct 27, 2026 customers cannot create a new token to set up v1. All remaining v1 API-token connections stop authenticating on **Apr 30, 2027**.
- The v2 account definition uses OAuth refresh tokens; token refresh belongs to the platform, not this transformer. Deploy this transformer before merging the draft INT-7750 integrations-config change at the INT-7759 v2 release, and only after INT-7751's v1→v2 migration map is live in config-backend production. Verify token refresh, router propagation, and v1 compatibility with a real linked account before release.

## Integration Functionalities

> Zendesk supports **Cloud mode** only.

### Supported Message Types

From `db-config.json`: `cloud: ["group", "identify", "track"]`. The code throws `Event type <type> is not supported` for anything else.

Supported source types: `android`, `androidKotlin`, `ios`, `iosSwift`, `web`, `unity`, `amp`, `cloud`, `warehouse`, `reactnative`, `flutter`, `cordova`, `shopify` (all cloud mode).

| Message type | What happens                                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Identify     | Create user fields if needed, create or update user, optionally update primary email and remove organization membership |
| Group        | Create organization fields if needed, create or update organization, then add the user to it (or only the organization) |
| Track        | Look up (or create) the user by email, then send a custom event to `users/{id}/events`                                  |

### Implementation

- **Language**: TypeScript (`transform.ts`) with JavaScript helpers. Not CDK v2.
- **Location**: `src/v0/destinations/zendesk/`
- **Processor vs Router**: Router destination (`transformAtV1: "router"`). `processRouterDest` uses `mapInBatches` with `sequentialProcessing: true`, so events in a router request are transformed one at a time, in order.
- **`saveDestinationResponse`**: `true`

### Batching Support

- **Supported**: No. Each event produces its own request(s).

### Rate Limits

Zendesk applies account-wide limits per plan, plus endpoint limits ([Rate limits](https://developer.zendesk.com/api-reference/introduction/rate-limits/)):

| Plan                              | Requests per minute |
| --------------------------------- | ------------------- |
| Team                              | 200                 |
| Growth / Professional             | 400                 |
| Enterprise                        | 700                 |
| Enterprise Plus / High Volume API | 2500                |

Endpoint limits relevant to this destination:

| Endpoint                           | Used by                | Limit                                                                                                                   |
| ---------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `POST users/create_or_update.json` | Identify, Group, Track | 5 requests per minute per unique end user ([Users](https://developer.zendesk.com/api-reference/ticketing/users/users/)) |
| Other endpoints used               | All                    | Account limit only. NEEDS REVIEW: Events API (`users/{id}/events`) limits                                               |

A 429 from an intermediate call becomes a `NetworkError` with a retryable error type (via `getDynamicErrorType`) for calls that throw. Calls that only log (see below) swallow it.

### Intermediate Calls

All intermediate calls use the same version-specific endpoint and authorization header as the final request (v1 Basic or v2 Bearer).

#### Identify

1. `GET user_fields.json`: reads existing user fields. On failure, logs and continues.
2. `POST user_fields.json` (one per new trait): creates a user field for each non-object trait not already present and not in the default list (`email`, `name`, `organizationId`, `timezone`, `phone`, `userId`, `id`). Failures are logged only.
3. `POST users/create_or_update.json`: **the actual create/update of the user**. Failure throws `NetworkError`.
4. If `searchByExternalId` and `traits.email`:
   - `GET users/{id}/identities` (errors are swallowed and the step is skipped)
   - `DELETE users/{id}/identities/{identityId}` to remove a non-primary identity that already has the new email
   - `PUT users/{id}/identities/{primaryIdentityId}` to set the new email on the current primary identity
5. If `removeUsersFromOrganization` and `traits.company.remove` and `traits.company.id`:
   - `GET users/search.json?query={email}`
   - `GET users/{id}/organization_memberships.json`
   - `DELETE users/{id}/organization_memberships/{membershipId}.json` when the **first** membership matches `traits.company.id`. Errors are logged and swallowed.

Why: Zendesk only stores custom user data in pre-defined user fields, and identity/membership changes need Zendesk IDs. Because the work is already done, the identify output is returned with status **299** (`SUPPRESS_EVENTS`). rudder-server marks it succeeded without sending it again.

#### Group

1. `GET` / `POST organization_fields.json`: same field auto-creation as identify, using `message.traits`.
2. If `sendGroupCallsWithoutUserId` and no `userId`: no further calls. The delivered request is `POST organizations/create_or_update.json`.
3. Otherwise:
   - `POST organizations/create_or_update.json`: creates/updates the organization to get its ID. A failure becomes `Couldn't create user membership ... as Organization ... wasn't created`.
   - `GET users/search.json?query={context.traits.email}`: finds the Zendesk user.
   - `POST users/create_or_update.json`: creates the user if not found and `context.traits` has `name` and `email`. Otherwise `User not found`.
   - `GET users/{id}/organization_memberships.json`: if the first membership is already this organization, the event fails with `User is already associated with organization`.
   - Delivered request: `POST organization_memberships.json`.

#### Track

1. `GET users/search.json?query={traits.email}`: finds the user. Failure throws `NetworkError`.
2. `POST users/create_or_update.json`: creates the user if not found.
3. Delivered request: `POST users/{zendeskUserId}/events`.

### Proxy Delivery

- **Supported**: Yes. `networkHandler.js` delegates ordinary responses to generic delivery and signals `REFRESH_TOKEN` for v2 401 responses; v1 401 responses keep generic behavior.

### User Deletion

- **Supported**: No. There is no `deleteUsers.js`.

### OAuth Support

- **Supported**: v2 router only, provided the refreshed token is present in event metadata. See [Authentication](#authentication).

### Additional Functionalities

- **Automatic custom field creation**: user fields (identify) and organization fields (group) are created on the fly for new non-object traits. Each field is created with `title`, `key` and `description` set to the trait name, and `active: true`.
- **`id` custom field**: `user_fields.id` / `organization_fields.id` are set to the external ID.
- **Primary email replacement**: see `searchByExternalId`.
- **Organization membership removal**: see `removeUsersFromOrganization`.

### Validations

| Event    | Rule                                                                              | Error                                                                                             |
| -------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| All      | Type must be identify, group or track                                             | `Event type <type> is not supported`                                                              |
| All      | `sourceName` must not be `zendesk`                                                | `Invalid source name. The source name \`zendesk\` is not allowed.` (track only, where it is read) |
| Identify | `userId` required                                                                 | `UserId is a mandatory field for identify`                                                        |
| Identify | `traits.name` (or `context.traits.name`) required                                 | `Missing required value from "name"`                                                              |
| Track    | `userId` required                                                                 | `UserId is a mandatory field for track`                                                           |
| Track    | `traits.email` (or `context.traits.email`) required                               | `email not found in traits.`                                                                      |
| Group    | `userId` required unless `sendGroupCallsWithoutUserId`                            | `UserId is a mandatory field for group`                                                           |
| Group    | `traits` required                                                                 | `Organisation Traits are missing. Aborting.`                                                      |
| Group    | User must exist or `context.traits.name` + `context.traits.email` must be present | `User not found`                                                                                  |
| Group    | User must not already be in the organization (first membership only)              | `User is already associated with organization`                                                    |

## General Queries

### Event Ordering

#### Identify

Required. Identify overwrites user attributes and can change the primary email, so an older event processed later writes stale data. The router processes events sequentially within a request.

#### Group

Required. Group creates/updates organization attributes (overwrite) and adds memberships. A stale group event can revert organization fields. A later identify with `company.remove` and an earlier group event can also conflict.

#### Track

Not strictly required. Events carry no timestamp from the RudderStack payload (the code does not map `timestamp`), so Zendesk records them at ingestion time. Out-of-order delivery changes the order shown in the user's event timeline. NEEDS REVIEW: confirm whether the Events API accepts a `created_at` on the event.

### Data Replay Feasibility

#### Missing Data Replay

- **Identify / Group**: Feasible only if replayed in order and no newer data has been sent since, otherwise profiles are overwritten with older values.
- **Track**: Feasible, but events are timestamped at ingestion (see above), so historical timing is lost.

#### Already Delivered Data Replay

- **Identify / Group**: Idempotent in effect (`create_or_update` upserts). Group replays with a user already in the organization fail with `User is already associated with organization`.
- **Track**: Not safe. The Events API has no dedupe key in the payload this destination sends, so replays create duplicate events. NEEDS REVIEW against the [Events API](https://developer.zendesk.com/api-reference/ticketing/users/events-api/events-api/) docs.

### Multiplexing

- **Identify**: Yes. Can return up to 4 responses: identity delete, identity update, membership delete and the user `create_or_update`. All of them have already been executed during transformation and are returned with status 299, so the server does not send them again.
- **Group / Track**: No. One delivered request each, plus the intermediate calls listed above.

## Version Information

### Current Version

- **Version:** `v2`
- **Where in code:** `src/v0/destinations/zendesk/config.js` (`getBaseEndpoint`)

Track uses the Events API (`/api/v2/users/{user_id}/events`), which is also under `/api/v2`.

### Version Deprecation

- **Status:** Supported
- **Sunset date:** None announced
- **Source:** [Change policy](https://developer.zendesk.com/api-reference/introduction/api_changes/)

Zendesk does not publish versioned REST APIs or version sunset dates. Changes follow the change policy: 3 months' notice for breaking changes to Business Critical endpoints, 1 month for Standard, 1 week for Beta.

**Auth deprecation is the live risk, not the API version.** Version 1 API token authentication is deactivated for good on 2027-04-30 ([announcement](https://support.zendesk.com/hc/en-us/articles/10851263566234-Announcing-the-removal-of-API-tokens-as-an-authentication-method-for-API-requests)). See [Authentication](#authentication).

No deprecation was found for the endpoints used (users, user identities, user fields, organizations, organization fields, organization memberships, events).

### Latest Available Version

- **Version:** `v2`
- **Released:** Unknown
- **Upgrade needed:** No
- **Source:** [Zendesk API changelog](https://developer.zendesk.com/api-reference/changelog/changelog/)

REST API v2 is the latest and only version.

## Documentation Links

### API Documentation

- [Users](https://developer.zendesk.com/api-reference/ticketing/users/users/) (create_or_update, search)
- [User Identities](https://developer.zendesk.com/api-reference/ticketing/users/user_identities/)
- [User Fields](https://developer.zendesk.com/api-reference/ticketing/users/user_fields/)
- [Organizations](https://developer.zendesk.com/api-reference/ticketing/organizations/organizations/)
- [Organization Fields](https://developer.zendesk.com/api-reference/ticketing/organizations/organization_fields/)
- [Organization Memberships](https://developer.zendesk.com/api-reference/ticketing/organizations/organization_memberships/)
- [Events API](https://developer.zendesk.com/api-reference/ticketing/users/events-api/events-api/)
- [Tracking events](https://developer.zendesk.com/documentation/ticketing/events/tracking-events/)
- [Rate limits](https://developer.zendesk.com/api-reference/introduction/rate-limits/)
- [Security and authentication](https://developer.zendesk.com/api-reference/introduction/security-and-auth/)
- [Set up a global OAuth client](https://developer.zendesk.com/documentation/marketplace/building-a-marketplace-app/set-up-a-global-oauth-client/)
- [Request header requirements for Marketplace apps](https://developer.zendesk.com/documentation/marketplace/building-a-marketplace-app/request-header-requirements-for-marketplace-apps/)
- [OAuth grant-type tokens](https://developer.zendesk.com/api-reference/ticketing/oauth/grant_type_tokens/)
- [Using OAuth authentication with your application](https://support.zendesk.com/hc/en-us/articles/4408845965210-Using-OAuth-authentication-with-your-application)
- [RudderStack Zendesk destination docs](https://www.rudderstack.com/docs/destinations/streaming-destinations/zendesk/)

### Changelog References

- **Changelog:** [Zendesk API changelog](https://developer.zendesk.com/api-reference/changelog/changelog/); [Developer updates (Zendesk help)](https://support.zendesk.com/hc/en-us/sections/4405298889242)
- **Deprecations:** [What is being removed](https://support.zendesk.com/hc/en-us/articles/4408843026714-What-is-being-removed-updated-August-2026); [API change policy](https://developer.zendesk.com/api-reference/introduction/api_changes/)
- **Versions:** Not versioned
- **Feed:** None found
- **Announcements:** [Removal of API tokens as an authentication method (deactivated 2027-04-30)](https://support.zendesk.com/hc/en-us/articles/10851263566234-Announcing-the-removal-of-API-tokens-as-an-authentication-method-for-API-requests); [Enhanced security guidelines for third-party apps, integrations, and bots](https://support.zendesk.com/hc/en-us/articles/9590471542170-Developer-update-Enhanced-security-guidelines-for-third-party-apps-integrations-and-bots); [OAuth refresh token grant type and token expirations](https://support.zendesk.com/hc/en-us/articles/9182123625370-Announcing-support-for-OAuth-refresh-token-grant-type-and-OAuth-access-and-refresh-token-expirations); [Deprecation of password access for APIs](https://support.zendesk.com/hc/en-us/articles/9941874259354-Deprecation-of-password-access-for-APIs)
- **Last checked:** 2026-11-16

The changelog covers changes announced after June 22, 2022; earlier ones are in Developer updates. No RSS/Atom feed exists for either. The Developer updates section is readable as JSON through the Help Center API: `https://support.zendesk.com/api/v2/help_center/en-us/sections/4405298889242/articles.json?sort_by=created_at&sort_order=desc`.

## RETL Functionality

See [docs/retl.md](docs/retl.md).

## Business Logic and Mappings

See [docs/businesslogic.md](docs/businesslogic.md).

## FAQ

<!-- Populated over time. -->
