import http from 'http';
import type { AddressInfo } from 'net';
import dns from 'dns';
import Koa from 'koa';
import bodyParser from 'koa-bodyparser';
import request from 'supertest';
import { httpGET, httpPOST, proxyRequest } from '../adapters/network';
import { EventTesterService } from '../services/eventTest/eventTester';
import { publicOnlyAgents } from '../util/utils';
import testEventRoutes from './testEvents';

// 127.0.0.1 is allowed here and stands in for a public host; 0.0.0.0 stays blocked but reaches the same server.
// utils reads the variable at load, so it is set just before that.
jest.mock('../util/utils', () => {
  process.env.ALLOW_IP_RANGES = '127.0.0.1/32';
  return jest.requireActual('../util/utils');
});

// runDestTransform is private, so spying on it needs a cast.
const eventTester = EventTesterService as unknown as {
  runDestTransform: () => Promise<{ payload: unknown }[]>;
};

type LookupCallback = (
  err: Error | null,
  address: string | dns.LookupAddress[],
  family?: number,
) => void;

describe('/test-router address restriction', () => {
  let target: http.Server;
  let app: http.Server;
  let port: number;
  const hits: string[] = [];

  const payload = (endpoint: string) => ({
    version: '1',
    type: 'REST',
    method: 'POST',
    endpoint,
    headers: {},
    params: {},
    body: { JSON: { a: 1 } },
    files: {},
  });

  const refused = (endpoint: string) => ({
    dest_transformed_payload: [payload(endpoint)],
    destination_response: ['[EACCES] :: Permission denied'],
    destination_response_status: [400],
  });

  const send = async (endpoint: string) => {
    jest.spyOn(eventTester, 'runDestTransform').mockResolvedValue([{ payload: payload(endpoint) }]);
    const response = await request(app)
      .post('/test-router/v0/webhook')
      .send({
        events: [
          {
            message: { type: 'track' },
            destination: { workspaceId: 'ws-1', destinationDefinition: {} },
            stage: { user_transform: false, dest_transform: true, send_to_destination: true },
          },
        ],
      });
    return response.body[0];
  };

  beforeAll(async () => {
    target = http.createServer((req, res) => {
      hits.push(req.url!);
      res.setHeader('Content-Type', 'text/plain');
      if (req.url === '/redirect-literal') {
        res.writeHead(307, { Location: `http://0.0.0.0:${port}/internal` });
      } else if (req.url === '/redirect-name') {
        res.writeHead(307, { Location: `http://private.test:${port}/internal` });
      }
      res.end('internal body');
    });
    target.on('connect', (req, socket) => {
      hits.push(`CONNECT ${req.url}`);
      socket.destroy();
    });
    await new Promise<void>((resolve) => {
      target.listen(0, '0.0.0.0', resolve);
    });
    port = (target.address() as AddressInfo).port;
    app = http.createServer(new Koa().use(bodyParser()).use(testEventRoutes).callback());
  });

  beforeEach(() => {
    hits.length = 0;
    // public.test resolves to the allowed address, private.test to a blocked one
    jest.spyOn(dns, 'lookup').mockImplementation(((
      host: string,
      options: dns.LookupOptions,
      cb: LookupCallback,
    ) => {
      const address = host === 'public.test' ? '127.0.0.1' : '0.0.0.0';
      return options.all ? cb(null, [{ address, family: 4 }]) : cb(null, address, 4);
    }) as typeof dns.lookup);
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    target.closeAllConnections();
    await new Promise((resolve) => {
      target.close(resolve);
    });
  });

  it.each([
    ['an IP literal', () => `http://0.0.0.0:${port}/internal`],
    ['an IPv6 literal', () => `http://[::1]:${port}/internal`],
    ['an https IP literal', () => `https://0.0.0.0:${port}/internal`],
    ['a name that resolves to a private address', () => `http://private.test:${port}/internal`],
  ])('refuses %s', async (_name, endpoint) => {
    expect(await send(endpoint())).toEqual(refused(endpoint()));
    expect(hits).toEqual([]);
  });

  it('refuses a private name when the lookup returns a single address', async () => {
    // Without family auto-selection, net.connect asks for one address instead of a list.
    const agent = publicOnlyAgents.httpAgent as http.Agent & { options: http.AgentOptions };
    jest.replaceProperty(agent, 'options', { ...agent.options, autoSelectFamily: false });
    const endpoint = `http://private.test:${port}/internal`;
    expect(await send(endpoint)).toEqual(refused(endpoint));
    expect(dns.lookup).toHaveBeenCalledWith(
      'private.test',
      expect.not.objectContaining({ all: true }),
      expect.any(Function),
    );
    expect(hits).toEqual([]);
  });

  it.each(['/redirect-literal', '/redirect-name'])(
    'refuses a redirect to a private address (%s)',
    async (path) => {
      const endpoint = `http://public.test:${port}${path}`;
      expect(await send(endpoint)).toEqual(refused(endpoint));
      expect(hits).toEqual([path]);
    },
  );

  it.each(['http', 'https'])('does not hand %s requests to a configured proxy', async (scheme) => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      [`${scheme}_proxy`]: `http://127.0.0.1:${port}`,
    });
    const endpoint = `${scheme}://0.0.0.0:${port}/internal`;
    expect(await send(endpoint)).toEqual(refused(endpoint));
    expect(hits).toEqual([]);
  });

  it('delivers to a public address', async () => {
    const endpoint = `http://public.test:${port}/ok`;
    expect(await send(endpoint)).toEqual({
      dest_transformed_payload: [payload(endpoint)],
      destination_response: ['internal body'],
      destination_response_status: [200],
    });
  });

  it('refuses requests a destination makes while transforming, on the batch route', async () => {
    const results: { success: boolean; response: { code?: string } }[] = [];
    jest.spyOn(eventTester, 'runDestTransform').mockImplementation(async () => {
      results.push(await httpGET(`http://0.0.0.0:${port}/internal`, {}));
      results.push(await httpPOST(`http://0.0.0.0:${port}/internal`, {}, {}));
      return [];
    });
    await request(app)
      .post('/test-router/v0/webhook/batch')
      .send({
        events: [{ type: 'track' }],
        destination: { workspaceId: 'ws-1', destinationDefinition: {} },
        stage: { user_transform: false, dest_transform: true, send_to_destination: false },
      });
    expect(results.map((r) => [r.success, r.response.code])).toEqual([
      [false, 'EACCES'],
      [false, 'EACCES'],
    ]);
    expect(hits).toEqual([]);
  });

  it('leaves live delivery unrestricted', async () => {
    await proxyRequest(payload(`http://0.0.0.0:${port}/internal`), 'WEBHOOK');
    expect(hits).toEqual(['/internal']);
  });
});
