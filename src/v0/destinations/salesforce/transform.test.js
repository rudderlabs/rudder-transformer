const { processRouterDest } = require('./transform');

const makeInput = (jobId, optionsUrl, secretUrl = undefined) => ({
  message: {
    type: 'identify',
    traits: { Email: `user${jobId}@example.com` },
    context: { externalId: [{ type: 'Salesforce-Lead', id: `lead-${jobId}` }] },
  },
  destination: {
    ID: 'same-destination',
    Config: { mapProperties: false },
    DestinationDefinition: { Name: 'SALESFORCE_OAUTH_SANDBOX' },
    deliveryAccount: { options: { instance_url: optionsUrl } },
  },
  metadata: { jobId, secret: { access_token: `token-${jobId}`, instance_url: secretUrl } },
});

describe('Salesforce router authorization', () => {
  it('uses the effective instance URL and token of each event in a mixed batch', async () => {
    const first = makeInput(1, 'https://first.salesforce.com');
    const second = makeInput(2, 'https://second.salesforce.com');
    const fallback = makeInput(3, '', 'https://fallback.salesforce.com');

    const responses = await processRouterDest([first, second, fallback], {});

    [first, second, fallback].forEach((input, index) => {
      const [request] = responses[index].batchedRequest;
      const expectedUrl =
        input.destination.deliveryAccount.options.instance_url ||
        input.metadata.secret.instance_url;
      expect(responses[index].destination).toEqual(input.destination);
      expect(responses[index].metadata).toEqual([input.metadata]);
      expect(request.endpoint).toBe(
        `${expectedUrl}/services/data/v50.0/sobjects/Lead/lead-${index + 1}?_HttpMethod=PATCH`,
      );
      expect(request.headers.Authorization).toBe(`Bearer token-${index + 1}`);
    });
  });

  it('reports a missing URL on its own event without failing other events in the batch', async () => {
    const first = makeInput(1, 'https://first.salesforce.com');
    const missing = makeInput(2, undefined);

    const responses = await processRouterDest([first, missing], {});

    expect(responses).toHaveLength(2);
    expect(responses[0].statusCode).toBe(200);
    expect(responses[1].destination).toEqual(missing.destination);
    expect(responses[1].metadata).toEqual([missing.metadata]);
    expect(responses[1].error).toContain('instance_url is undefined/null');
  });
});
