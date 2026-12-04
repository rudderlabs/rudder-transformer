const { when } = require("jest-when");
jest.mock("node-fetch");
const fetch = require("node-fetch", () => jest.fn());

const { userTransformHandler } = require("../../src/util/customTransformer");

// A transformation may return a SharedArrayBuffer or a resizable ArrayBuffer. isolated-vm
// serializes these natively across the isolate boundary, and a buffer can outlive the isolate
// that created it. These tests run such transformations through the real transformation path
// (src/util/ivmFactory.js) against the natively built module; the rest of the
// user_transformation suite mocks isolated-vm, so nothing else exercises that native path.
// The guarantee is that the handler completes deterministically and the worker process does
// not crash; the test process surviving the run is the check.

const randomID = () =>
  Math.random()
    .toString(36)
    .substring(2, 15);

const mockTransformationCode = (versionId, code) => {
  const respBody = { code, name: "sab", codeVersion: "1", versionId };
  const url = `https://api.rudderlabs.com/transformation/getByVersionId?versionId=${versionId}`;
  when(fetch)
    .calledWith(url)
    .mockResolvedValue({
      status: 200,
      json: jest.fn().mockResolvedValue(respBody)
    });
};

const inputAt = () => [
  {
    message: { type: "track", event: "Order Completed", properties: { revenue: 10 } },
    metadata: { messageId: randomID() },
    destination: { Transformations: [{ VersionID: "1" }] }
  }
];

describe("User transformation returning SharedArrayBuffer / resizable ArrayBuffer", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it("handles a transformation that returns a SharedArrayBuffer without crashing the worker", async () => {
    const versionId = randomID();
    mockTransformationCode(
      versionId,
      `export function transformEvent(event, metadata) {
         const sab = new SharedArrayBuffer(1024);
         new Uint8Array(sab)[0] = 7;
         event.properties = event.properties || {};
         event.properties.buf = sab;
         return event;
       }`
    );

    const output = await userTransformHandler(inputAt(), versionId, []);

    // The handler must resolve (no abort) and the transform must have run: isolated-vm shares
    // the SharedArrayBuffer's backing store across the boundary, so the value survives the
    // isolate.
    expect(output).toHaveLength(1);
    expect(output[0].error).toBeUndefined();
    // The returned value crosses realms (isolate -> host -> jest vm), so match by type tag and
    // size rather than instanceof, which is realm-sensitive.
    const buf = output[0].transformedEvent.properties.buf;
    expect(Object.prototype.toString.call(buf)).toBe("[object SharedArrayBuffer]");
    expect(buf.byteLength).toBe(1024);
  });

  it("handles a transformation that returns a resizable ArrayBuffer without crashing the worker", async () => {
    const versionId = randomID();
    mockTransformationCode(
      versionId,
      `export function transformEvent(event, metadata) {
         const ab = new ArrayBuffer(8, { maxByteLength: 1024 });
         ab.resize(512);
         event.properties = event.properties || {};
         event.properties.buf = ab;
         return event;
       }`
    );

    const output = await userTransformHandler(inputAt(), versionId, []);

    expect(output).toHaveLength(1);
    expect(output[0].error).toBeUndefined();
  });

  it("stays up when many transformations return SharedArrayBuffers in sequence", async () => {
    const versionId = randomID();
    mockTransformationCode(
      versionId,
      `export function transformEvent(event, metadata) {
         event.properties = event.properties || {};
         event.properties.buf = new SharedArrayBuffer(4096);
         return event;
       }`
    );

    // Each call creates and disposes an isolate (no ivm cache). A single surviving abort here
    // would fail the suite; the loop exercises repeated isolate create/dispose with a shared buffer.
    for (let i = 0; i < 25; i++) {
      // eslint-disable-next-line no-await-in-loop
      const output = await userTransformHandler(inputAt(), versionId, []);
      expect(output).toHaveLength(1);
      expect(output[0].error).toBeUndefined();
    }
  });
});
