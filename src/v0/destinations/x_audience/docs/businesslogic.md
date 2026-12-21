# X Audience Business Logic

## Request

- **Method**: `POST`
- **Endpoint**: `https://ads-api.twitter.com/12/accounts/:account_id/custom_audiences/:audience_id/users`
  - `:account_id` = first value of `JSON.parse(Config.accountId)`
  - `:audience_id` = `Config.audienceId` (from connection config)
- **Headers**: `Authorization: OAuth ...` (OAuth 1.0a, signed per request), `Content-Type: application/json`
- **Body**: JSON array of operation objects (`body.JSON_ARRAY = { batch: JSON.stringify(operations) }`)

## Flow

1. `processRouterDest` runs `processRecordEvent` on each input.
2. `processRecordEvent`:
   - Rejects non-`record` types.
   - `operation_type`: `Delete` when `action === "delete"`, otherwise `Update` (insert and update both add users).
   - `params`: `effective_at`, `expires_at` and `users: [getUserDetails(fields, config)]`, empty values removed.
3. `batchEvents`:
   - Groups by `[operation_type, effective_at, expires_at]`.
   - Within a group, merges all users into one operation until the users JSON reaches 4,000,000 bytes.
   - Packs operations into requests of at most 2500 operations or 4,000,000 bytes.
4. Each request is signed with the secret from the batch's metadata and returned with all metadata attached.

## Field Mapping (`getUserDetails`)

| VDM field         | Destination field     | Hashed when `enableHash` |
| ----------------- | --------------------- | ------------------------ |
| `email`           | `email`               | Yes (SHA-256)            |
| `phone_number`    | `phone_number`        | Yes                      |
| `handle`          | `handle`              | Yes                      |
| `device_id`       | `device_id`           | Yes                      |
| `twitter_id`      | `twitter_id`          | Yes                      |
| `partner_user_id` | `partner_user_id`     | Never                    |
| `effective_at`    | `params.effective_at` | No                       |
| `expires_at`      | `params.expires_at`   | No                       |

- Each identifier is split on `,` and sent as an array.

### Normalization (rollout behind `X_AUDIENCE_NORMALIZATION_ENABLED_WORKSPACE_IDS`)

Set the env var to comma-separated workspace IDs, or `ALL`. Unset means the legacy path: values are split and hashed as sent, with no trim or lowercase.

For enabled workspaces, `normalization.ts` runs every split value through `processAudienceRecord` (`src/v0/util/audienceUtils.ts`), following [X's user data rules](https://docs.x.com/x-ads-api/audiences):

| Field             | Normalize                                                     | Valid when   |
| ----------------- | ------------------------------------------------------------- | ------------ |
| `email`           | trim, lowercase                                               | email format |
| `phone_number`    | trim (no format in X audience docs)                           | not empty    |
| `handle`          | drop a leading `@`, trim, lowercase                           | not empty    |
| `device_id`       | trim, lowercase all-capital UUIDs (IDFA), keep case otherwise | not empty    |
| `twitter_id`      | trim                                                          | not empty    |
| `partner_user_id` | trim, never hashed                                            | not empty    |

- Blank values between commas are skipped. Values that fail the check above are dropped and counted on `x_audience_invalid_field`.
- `enableHash` on with a value that already looks like SHA-256, or off with one that doesn't, fails the record (`audience_hashing_inconsistency`).
- With hashing off, pre-hashed values are sent as received, after the split trim.
- A record with no valid identifier left fails with `[X AUDIENCE]: No valid identifier after normalization`.

## Example

Input:

```json
{
  "type": "record",
  "action": "insert",
  "fields": { "email": "a@x.com,b@x.com", "partner_user_id": "p1" }
}
```

Request body (hashing on):

```json
[
  {
    "operation_type": "Update",
    "params": {
      "users": [{ "email": ["<sha256 a@x.com>", "<sha256 b@x.com>"], "partner_user_id": ["p1"] }]
    }
  }
]
```

## Known Issues

- Uses host `ads-api.twitter.com`; X docs now use `ads-api.x.com`.

## Use Cases

- Mirror a warehouse segment into an X Custom Audience for ad targeting or exclusion.
