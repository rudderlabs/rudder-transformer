// A mocked Company response body; null and '' are the empty bodies that take the retry path.
type CompanyResponseBody = Record<string, unknown> | null | '';

type MalformedGroupResponse = {
  action: 'search' | 'create' | 'update';
  name: string;
  accessKey: string;
  response: CompanyResponseBody;
  responseHeaders?: Record<string, string>;
  statusCode: number;
  errorType: string;
};

// Simulated malformed HTTP-200 Company responses; the triggering body was not captured.
export const malformedGroupResponses: MalformedGroupResponse[] = [
  {
    action: 'search',
    name: 'Search null body',
    accessKey: 'search-null-body-access-key',
    response: null,
    statusCode: 500,
    errorType: 'retryable',
  },
  {
    action: 'create',
    name: 'Create empty body',
    accessKey: 'create-empty-body-access-key',
    response: '',
    statusCode: 500,
    errorType: 'retryable',
  },
  {
    action: 'update',
    name: 'Update null body',
    accessKey: 'update-null-body-access-key',
    response: null,
    statusCode: 500,
    errorType: 'retryable',
  },
  {
    action: 'search',
    name: 'Search failed despite empty records',
    accessKey: 'search-failed-with-records-access-key',
    response: { result: false, errorCode: 'GU_2400', data: { records: [] } },
    statusCode: 429,
    errorType: 'throttled',
  },
  {
    action: 'create',
    name: 'Create failed despite Gsid',
    accessKey: 'create-failed-with-gsid-access-key',
    response: {
      result: false,
      errorCode: 'GU_1101',
      data: { records: [{ Gsid: 'failed-create' }] },
    },
    statusCode: 500,
    errorType: 'retryable',
  },
  {
    action: 'update',
    name: 'Update failed despite Gsid',
    accessKey: 'update-failed-with-gsid-access-key',
    response: {
      result: false,
      errorCode: 'GSOBJ_1006',
      data: { records: [{ Gsid: 'failed-update' }] },
    },
    statusCode: 400,
    errorType: 'aborted',
  },
  {
    action: 'search',
    name: 'Search missing data',
    accessKey: 'search-null-data-access-key',
    response: { data: null },
    statusCode: 400,
    errorType: 'aborted',
  },
  {
    action: 'search',
    name: 'Search missing records after data object',
    accessKey: 'search-missing-records-access-key',
    response: { data: {} },
    statusCode: 400,
    errorType: 'aborted',
  },
  {
    action: 'search',
    name: 'Search response with headers',
    accessKey: 'search-response-headers-access-key',
    response: { data: {} },
    responseHeaders: { 'set-cookie': 'private-session=secret', 'x-request-id': 'request-123' },
    statusCode: 400,
    errorType: 'aborted',
  },
  {
    action: 'search',
    name: 'Search non-array records',
    accessKey: 'search-non-array-records-access-key',
    response: { data: { records: {} } },
    statusCode: 400,
    errorType: 'aborted',
  },
  {
    action: 'search',
    name: 'Search unknown error',
    accessKey: 'search-unknown-error-access-key',
    response: { result: false, errorCode: '__proto__' },
    statusCode: 400,
    errorType: 'aborted',
  },
  {
    action: 'search',
    name: 'Search rate limited',
    accessKey: 'search-rate-limited-access-key',
    response: { result: false, errorCode: 'GU_2400', errorDesc: 'Too many request' },
    statusCode: 429,
    errorType: 'throttled',
  },
  {
    action: 'search',
    name: 'Search server error',
    accessKey: 'search-server-error-access-key',
    response: { result: false, errorCode: 'GU_1101', errorDesc: 'Oops, something went wrong.' },
    statusCode: 500,
    errorType: 'retryable',
  },
  {
    action: 'create',
    name: 'Create missing data',
    accessKey: 'create-null-data-access-key',
    response: { data: null },
    statusCode: 400,
    errorType: 'aborted',
  },
  {
    action: 'create',
    name: 'Create rejected',
    accessKey: 'create-rejected-access-key',
    response: { result: false, errorCode: 'GSOBJ_1006', errorDesc: 'Invalid company' },
    statusCode: 400,
    errorType: 'aborted',
  },
  {
    action: 'create',
    name: 'Create empty records',
    accessKey: 'create-empty-records-access-key',
    response: { data: { records: [] } },
    statusCode: 400,
    errorType: 'aborted',
  },
  {
    action: 'create',
    name: 'Create missing Gsid',
    accessKey: 'create-missing-gsid-access-key',
    response: { data: { records: [{}] } },
    statusCode: 400,
    errorType: 'aborted',
  },
  {
    action: 'update',
    name: 'Update missing data',
    accessKey: 'update-null-data-access-key',
    response: { data: null },
    statusCode: 400,
    errorType: 'aborted',
  },
  {
    action: 'update',
    name: 'Update rejected',
    accessKey: 'update-rejected-access-key',
    response: { result: false, errorCode: 'GSOBJ_1006', errorDesc: 'Invalid company' },
    statusCode: 400,
    errorType: 'aborted',
  },
  {
    action: 'update',
    name: 'Update missing Gsid',
    accessKey: 'update-missing-gsid-access-key',
    response: { data: { records: [{}] } },
    statusCode: 400,
    errorType: 'aborted',
  },
  ...['GSOBJ_1009', 'GSOBJ_1013', 'GSOBJ_1017'].map(
    (errorCode): MalformedGroupResponse => ({
      action: 'create',
      name: `Create server error ${errorCode}`,
      accessKey: `create-${errorCode}-access-key`,
      response: { result: false, errorCode, errorDesc: 'Server error' },
      statusCode: 500,
      errorType: 'retryable',
    }),
  ),
];

export const groupProcessorInput = (name: string, accessKey: string) => ({
  destination: {
    Config: {
      domain: 'demo-domain.gainsightcloud.com',
      accessKey,
      companyMap: [],
    },
  },
  message: {
    type: 'group',
    traits: { name },
    context: { traits: { email: 'group-user@example.com' } },
  },
});

export const groupRouterInput = (name: string, accessKey: string) => ({
  ...groupProcessorInput(name, accessKey),
  metadata: { jobId: 1, userId: 'group-user' },
});

// The error carries only errorCode, errorDesc and requestId, never the rest of the body.
// An empty body takes the retry path instead, which reports the body as ''.
const errorDetails = (response: CompanyResponseBody) => {
  if (!response) return '';
  const { errorCode, errorDesc, requestId } = response;
  return { errorCode, errorDesc, requestId };
};

export const groupError = (
  action: string,
  response: CompanyResponseBody,
  statusCode: number,
  errorType: string,
  feature: 'processor' | 'router',
) => ({
  error: JSON.stringify({
    message: response
      ? `failed to ${action} group: unexpected response`
      : `failed to ${action} group`,
    destinationResponse: { response: errorDetails(response), status: 200 },
  }),
  statTags: {
    destType: 'GAINSIGHT',
    errorCategory: 'network',
    errorType,
    feature,
    implementation: 'native',
    module: 'destination',
  },
  statusCode,
});
