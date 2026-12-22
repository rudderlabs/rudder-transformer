const { ConfigurationError, InstrumentationError } = require('@rudderstack/integrations-lib');
const { getBoardId, populatePayload } = require('./util');

describe('getBoardId', () => {
  const config = { boardId: '339283933' };

  const buildMessage = (externalBoardId) => ({
    context: { externalId: [{ type: 'boardId', id: externalBoardId }] },
  });

  const validCases = [
    { name: 'externalId string', message: buildMessage('5028613438'), expected: '5028613438' },
    { name: 'externalId number', message: buildMessage(5028613438), expected: '5028613438' },
    {
      name: 'externalId with spaces',
      message: buildMessage(' 5028613438 '),
      expected: '5028613438',
    },
    { name: 'config fallback', message: {}, expected: '339283933' },
  ];

  const invalidCases = [
    { name: 'second board id', boardId: '5028613438, 5028613411' },
    { name: 'list syntax', boardId: '[5028613438, 5028613411]' },
    { name: 'query breakout', boardId: '1) { name } users { id name email } boards (ids: 2' },
    {
      name: 'mutation breakout',
      boardId: '1, item_name: "x") {id} delete_board (board_id: 2) {id} x: create_item (',
    },
    { name: 'quotes', boardId: '"1"' },
    { name: 'newline', boardId: '1\n2' },
    { name: 'comment', boardId: '1 #' },
    { name: 'array', boardId: ['1', '2'] },
    { name: 'object', boardId: { id: '1' } },
    { name: 'exponent number', boardId: 1e21 },
  ];

  it.each(validCases)('should return the board id: $name', ({ message, expected }) => {
    expect(getBoardId(message, config)).toBe(expected);
  });

  it.each(invalidCases)('should reject from externalId: $name', ({ boardId }) => {
    expect(() => getBoardId(buildMessage(boardId), config)).toThrow(
      new InstrumentationError('boardId in externalId must contain only digits'),
    );
  });

  it.each(invalidCases)('should reject from config: $name', ({ boardId }) => {
    expect(() => getBoardId({}, { boardId })).toThrow(
      new ConfigurationError('boardId must contain only digits'),
    );
  });

  it('should throw when no board id is set', () => {
    expect(() => getBoardId({}, {})).toThrow(new ConfigurationError('boardId is a required field'));
  });
});

describe('populatePayload', () => {
  const boardDetails = { response: { data: { boards: [{ name: 'Board', columns: [] }] } } };

  it('should reject a non-numeric board id before building the mutation', () => {
    const message = {
      context: { externalId: [{ type: 'boardId', id: '1) {id} x: create_item (' }] },
    };
    expect(() => populatePayload(message, { boardId: '339283933' }, boardDetails)).toThrow(
      new InstrumentationError('boardId in externalId must contain only digits'),
    );
  });
});
