# MoEngage Reverse ETL Functionality

MoEngage supports `warehouse` as a source type in `rudder-integrations-config`, with cloud connection mode. Reverse ETL syncs that produce standard RudderStack Identify, Track or Alias messages use the same transformer and MoEngage Data APIs as event-stream sources. Track events go to the Create Event API (`POST /v1/event/<workspace_id>`); the transformer processes requests individually rather than batching them.

This does **not** imply support for VDM V1 or VDM V2 records: `supportsVisualMapper` is not configured, `record` is not a supported message type and the transformer has no record handler.

## Track event deduplication

The optional cloud-only **Deduplication Key** destination setting takes an event field path, such as `properties.event_id`. When the field resolves to a non-empty string or a number (including `0`), its string value is sent as top-level `dedup_id` on the Track API payload, while the original field remains in `actions[0].attributes`. This works with `useObjectData` enabled or disabled. If the key is empty or absent, or its path is missing or resolves to null, an empty string, a boolean, an object or an array, no `dedup_id` is sent; the event is still delivered. There is no `messageId` fallback.

MoEngage must enable deduplication for the workspace. Map a field uniquely identifying each event; reusing an ID may discard an updated event, since MoEngage keeps the first event and can ignore later payload differences.

## Connection configuration

Configure the MoEngage API ID (workspace ID), API Key, and region as for event-stream cloud delivery. Warehouse/Reverse ETL Identify and Alias calls are otherwise unchanged; device mode and VDM record actions are outside this flow.

## References

- [MoEngage Data APIs Overview](https://developers.moengage.com/hc/en-us/articles/4404674776724-Overview)
- [MoEngage Track Event API](https://www.moengage.com/docs/api/event/track-event)
- [RudderStack MoEngage destination](https://rudderstack.com/docs/destinations/streaming-destinations/moengage/)
