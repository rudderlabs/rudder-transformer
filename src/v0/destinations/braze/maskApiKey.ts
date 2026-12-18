const API_KEY_ECHO = /(invalid api key:\s*).+/i;

/**
 * Braze repeats the API key in its 401 message: `Invalid API key: <key>`.
 * Mask it before the response reaches job errors, Live Events or logs.
 */
const maskApiKey = <T extends { response?: unknown }>(brazeResponse: T): T => {
  const response = brazeResponse.response as { message?: unknown } | undefined;
  const message = response?.message;
  if (typeof message !== 'string' || !API_KEY_ECHO.test(message)) {
    return brazeResponse;
  }
  return {
    ...brazeResponse,
    response: { ...response, message: message.replace(API_KEY_ECHO, '$1******') },
  };
};

export { maskApiKey };
