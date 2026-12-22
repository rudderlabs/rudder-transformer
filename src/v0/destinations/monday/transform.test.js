const { InstrumentationError } = require('@rudderstack/integrations-lib');
const { httpPOST } = require('../../../adapters/network');
const { process } = require('./transform');

jest.mock('../../../adapters/network', () => ({ httpPOST: jest.fn() }));

describe('process board id', () => {
  const destination = {
    Config: {
      apiToken: 'dummy-token',
      boardId: '339283933',
      whitelistedEvents: [{ eventName: 'create an item' }],
    },
  };

  const buildMessage = (externalBoardId) => ({
    type: 'track',
    event: 'create an item',
    properties: { name: 'Task 1' },
    context: { externalId: [{ type: 'boardId', id: externalBoardId }] },
  });

  beforeEach(() => {
    httpPOST.mockReset();
    httpPOST.mockResolvedValue({
      success: true,
      response: { status: 200, data: { data: { boards: [{ name: 'Board', columns: [] }] } } },
    });
  });

  it('should use the validated board id in the lookup and the mutation', async () => {
    const result = await process({ message: buildMessage(' 5028613438 '), destination });

    expect(httpPOST.mock.calls[0][1]).toEqual({
      query:
        'query { boards (ids: 5028613438) { name, columns {id title type settings_str}, groups {id title} }}',
    });
    expect(result).toEqual({
      version: '1',
      type: 'REST',
      method: 'POST',
      endpoint: 'https://api.monday.com/v2',
      headers: { 'Content-Type': 'application/json', Authorization: 'dummy-token' },
      params: {},
      body: {
        JSON: {
          query:
            'mutation { create_item (board_id: 5028613438, item_name: "Task 1", column_values: "{}") {id}}',
        },
        JSON_ARRAY: {},
        XML: {},
        FORM: {},
      },
      files: {},
    });
  });

  it('should reject a non-numeric board id before the lookup request', async () => {
    await expect(
      process({ message: buildMessage('1) { name } users { email } boards (ids: 2'), destination }),
    ).rejects.toThrow(new InstrumentationError('boardId in externalId must contain only digits'));
    expect(httpPOST).not.toHaveBeenCalled();
  });
});
