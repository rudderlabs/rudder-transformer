const { ConfigurationError, InstrumentationError } = require('@rudderstack/integrations-lib');
const { httpPOST } = require('../../../adapters/network');
const { process } = require('./transform');
const { getBoardId, populatePayload } = require('./util');

jest.mock('../../../adapters/network', () => ({ httpPOST: jest.fn() }));

const CONFIG_BOARD_ID = '339283933';
const board = { name: 'Board', columns: [], groups: [] };

const buildMessage = (externalBoardId) => ({
  type: 'track',
  event: 'create an item',
  properties: { name: 'Task 1' },
  context:
    externalBoardId === undefined ? {} : { externalId: [{ type: 'boardId', id: externalBoardId }] },
});

const buildConfig = (boardId = CONFIG_BOARD_ID) => ({
  apiToken: 'dummy-token',
  boardId,
  whitelistedEvents: [{ eventName: 'create an item' }],
});

const maliciousBoardIds = [
  ['second board id', '5028613438, 5028613411'],
  ['list syntax', '[5028613438, 5028613411]'],
  ['query breakout', '1) { name } users { id name email } boards (ids: 2'],
  ['mutation breakout', '1, item_name: "x") {id} delete_board (board_id: 2) {id} x: create_item ('],
  ['quotes', '"1"'],
  ['newline', '1\n2'],
  ['comment', '1 #'],
  ['array', ['1', '2']],
  ['object', { id: '1' }],
  ['exponent number', 1e21],
];

describe('monday board id', () => {
  beforeEach(() => {
    httpPOST.mockReset();
    httpPOST.mockResolvedValue({
      success: true,
      response: { status: 200, data: { data: { boards: [board] } } },
    });
  });

  describe.each(maliciousBoardIds)('%s', (_, boardId) => {
    it('is rejected from externalId before the lookup query is sent', async () => {
      await expect(
        process({ message: buildMessage(boardId), destination: { Config: buildConfig() } }),
      ).rejects.toThrow(InstrumentationError);
      expect(httpPOST).not.toHaveBeenCalled();
    });

    it('is rejected from config before the lookup query is sent', async () => {
      await expect(
        process({ message: buildMessage(), destination: { Config: buildConfig(boardId) } }),
      ).rejects.toThrow(ConfigurationError);
      expect(httpPOST).not.toHaveBeenCalled();
    });

    it('is rejected by the create_item mutation builder', () => {
      const boardDetails = { response: { data: { boards: [board] } } };
      expect(() => populatePayload(buildMessage(boardId), buildConfig(), boardDetails)).toThrow(
        InstrumentationError,
      );
    });
  });

  it.each([
    ['externalId string', '5028613438', '5028613438'],
    ['externalId number', 5028613438, '5028613438'],
    ['externalId with surrounding spaces', ' 5028613438 ', '5028613438'],
    ['config fallback', undefined, CONFIG_BOARD_ID],
  ])('uses the %s in both queries', async (_, externalBoardId, expected) => {
    const result = await process({
      message: buildMessage(externalBoardId),
      destination: { Config: buildConfig() },
    });
    expect(httpPOST.mock.calls[0][1].query).toBe(
      `query { boards (ids: ${expected}) { name, columns {id title type settings_str}, groups {id title} }}`,
    );
    expect(result.body.JSON.query).toBe(
      `mutation { create_item (board_id: ${expected}, item_name: "Task 1", column_values: "{}") {id}}`,
    );
  });

  it('throws ConfigurationError when no board id is set', () => {
    expect(() => getBoardId(buildMessage(), {})).toThrow('boardId is a required field');
  });
});
