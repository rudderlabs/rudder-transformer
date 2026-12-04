const { InstrumentationError } = require('@rudderstack/integrations-lib');
const { trackPayloadBuilder } = require('./serverSideTransform');

const malformedLineItems = ['x', '', {}, { 0: { id: 1 } }, 123, 0, false, [null], ['x']];
const absentLineItems = [undefined, null, []];
const lineItemsError = new InstrumentationError('Invalid line_items: expected an array of objects');

describe('pixel-app webhook trackPayloadBuilder', () => {
  it.each(malformedLineItems)('rejects malformed orders_fulfilled line items: %j', (lineItems) => {
    expect(() => trackPayloadBuilder({ line_items: lineItems }, 'orders_fulfilled')).toThrow(
      lineItemsError,
    );
  });

  it.each(absentLineItems)('preserves absent orders_fulfilled line items: %j', (lineItems) => {
    const message = trackPayloadBuilder({ line_items: lineItems }, 'orders_fulfilled');
    expect(message.properties.products).toEqual([]);
  });
});
