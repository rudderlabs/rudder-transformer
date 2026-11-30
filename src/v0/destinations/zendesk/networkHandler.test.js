const { networkHandler } = require('./networkHandler');

const handler = new networkHandler();
const destinationResponse = { status: 401, response: { error: 'Unauthorized' } };

describe('Zendesk final delivery authentication failures', () => {
  it.each([2, 3])('signals refresh for version %s HTTP 401', (destinationVersion) => {
    expect(() =>
      handler.responseHandler({
        destinationResponse,
        destinationRequest: { destinationVersion },
        destType: 'zendesk',
      }),
    ).toThrow(expect.objectContaining({ authErrorCategory: 'REFRESH_TOKEN', status: 401 }));
  });

  it.each([undefined, 0, 1])('retains generic behavior for v1 version %s', (destinationVersion) => {
    try {
      handler.responseHandler({
        destinationResponse,
        destinationRequest: { destinationVersion },
        destType: 'zendesk',
      });
      throw new Error('Expected a delivery error');
    } catch (error) {
      expect(error.status).toBe(401);
      expect(error.authErrorCategory).toBe('');
      expect(error.message).toContain('[Generic Response Handler]');
    }
  });

  it('retains generic behavior for a non-401 v2 error', () => {
    try {
      handler.responseHandler({
        destinationResponse: { status: 403, response: {} },
        destinationRequest: { destinationVersion: 2 },
        destType: 'zendesk',
      });
      throw new Error('Expected a delivery error');
    } catch (error) {
      expect(error.status).toBe(403);
      expect(error.authErrorCategory).toBe('');
      expect(error.message).toContain('[Generic Response Handler]');
    }
  });
});
