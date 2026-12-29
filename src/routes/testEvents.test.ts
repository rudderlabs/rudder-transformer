import http from 'http';
import type { AddressInfo } from 'net';
import dns from 'dns';
import Koa from 'koa';
import bodyParser from 'koa-bodyparser';
import request from 'supertest';
import { httpGET, httpPOST } from '../adapters/network';
import { EventTesterService } from '../services/eventTest/eventTester';
import { publicOnlyAgents } from '../util/utils';
import deliveryRoutes from './delivery';
import testEventRoutes from './testEvents';

// 127.0.0.1 is allowed here and stands in for a public host; 0.0.0.0 stays blocked but reaches the same server.
// utils reads these variables at load, so they are set just before that.
jest.mock('../util/utils', () => {
  process.env.ALLOW_IP_RANGES = '127.0.0.1/32';
  process.env.BLOCK_HOST_NAMES = 'denied.test';
  return jest.requireActual('../util/utils');
});

// runDestTransform is private, so spying on it needs a cast.
const eventTester = EventTesterService as unknown as {
  runDestTransform: () => Promise<{ payload: unknown }[]>;
};

// Narrowed to the overload utils calls, because spyOn cannot pick one.
const resolver = dns.promises.Resolver.prototype as unknown as {
  resolve4: (host: string) => Promise<dns.RecordWithTtl[]>;
};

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
    destination_response: ['[EBLOCKED] :: Access to private or blocked addresses is not allowed'],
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
    // A proxy set on the machine running the tests would take the live delivery request.
    ['http_proxy', 'https_proxy', 'all_proxy'].forEach((name) => {
      delete process.env[name];
      delete process.env[name.toUpperCase()];
    });
    target = http.createServer((req, res) => {
      hits.push(req.url!);
      res.setHeader('Content-Type', 'text/plain');
      if (req.url === '/redirect-literal') {
        res.writeHead(307, { Location: `http://0.0.0.0:${port}/internal` });
      } else if (req.url === '/redirect-name') {
        res.writeHead(307, { Location: `http://private.test:${port}/internal` });
      } else if (req.url === '/redirect-denied') {
        res.writeHead(307, { Location: `http://denied.test:${port}/internal` });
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
    app = http.createServer(
      new Koa().use(bodyParser()).use(testEventRoutes).use(deliveryRoutes).callback(),
    );
  });

  beforeEach(() => {
    hits.length = 0;
    // private.test resolves to a blocked address, unknown.test does not resolve,
    // ipv6only.test has no IPv4 address, other names are allowed
    jest.spyOn(resolver, 'resolve4').mockImplementation(async (host) => {
      if (host === 'unknown.test') {
        throw Object.assign(new Error('queryA ENOTFOUND'), { code: 'ENOTFOUND' });
      }
      if (host === 'ipv6only.test') {
        return [];
      }
      return [{ address: host === 'private.test' ? '0.0.0.0' : '127.0.0.1', ttl: 60 }];
    });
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
    ['a name in BLOCK_HOST_NAMES', () => `http://denied.test:${port}/internal`],
  ])('refuses %s', async (_name, endpoint) => {
    expect(await send(endpoint())).toEqual(refused(endpoint()));
    expect(hits).toEqual([]);
  });

  it.each([
    ['httpAgent', 'http', '0.0.0.0'],
    ['httpsAgent', 'https', '0.0.0.0'],
    ['httpAgent', 'http', 'denied.test'],
    ['httpsAgent', 'https', 'denied.test'],
  ] as const)('leaves no entry on %s after refusing %s://%s', async (agent, scheme, host) => {
    const endpoint = `${scheme}://${host}:${port}/internal`;
    expect(await send(endpoint)).toEqual(refused(endpoint));
    const names = Object.keys(publicOnlyAgents[agent].sockets);
    expect(names.filter((name) => name.startsWith(`${host}:`))).toEqual([]);
  });

  it.each([
    ['does not resolve', 'unknown.test'],
    ['has no IPv4 address', 'ipv6only.test'],
  ])('reports a name that %s as a DNS failure', async (_name, host) => {
    const endpoint = `http://${host}:${port}/internal`;
    expect(await send(endpoint)).toEqual({
      dest_transformed_payload: [payload(endpoint)],
      destination_response: ['[ENOTFOUND] :: DNS lookup failed'],
      destination_response_status: [400],
    });
    expect(hits).toEqual([]);
  });

  it.each(['/redirect-literal', '/redirect-name', '/redirect-denied'])(
    'refuses a redirect to a blocked host (%s)',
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
    const results: { success: boolean; response: { code?: string; message?: string } }[] = [];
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
    expect(results.map((r) => [r.success, r.response.code, r.response.message])).toEqual([
      [false, 'EBLOCKED', 'access to private or blocked addresses is not allowed'],
      [false, 'EBLOCKED', 'access to private or blocked addresses is not allowed'],
    ]);
    expect(hits).toEqual([]);
  });

  it('leaves live delivery unrestricted', async () => {
    const response = await request(app)
      .post('/v0/destinations/webhook/proxy')
      .send(payload(`http://0.0.0.0:${port}/internal`));
    expect(response.status).toBe(200);
    expect(hits).toEqual(['/internal']);
  });
});
