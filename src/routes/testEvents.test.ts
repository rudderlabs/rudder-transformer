import http from 'http';
import type { AddressInfo } from 'net';
import dns from 'dns';
import Koa from 'koa';
import bodyParser from 'koa-bodyparser';
import request from 'supertest';
import { httpGET, httpPOST, proxyRequest } from '../adapters/network';
import { EventTesterService } from '../services/eventTest/eventTester';
import testEventRoutes from './testEvents';

// 127.0.0.1 is allowed here and stands in for a public host; 0.0.0.0 stays blocked but reaches the same server.
// utils reads the variable at load, so it is set just before that.
jest.mock('../util/utils', () => {
  process.env.ALLOW_IP_RANGES = '127.0.0.1/32';
  return jest.requireActual('../util/utils');
});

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

  const send = async (endpoint: string) => {
    jest
      .spyOn(EventTesterService as any, 'runDestTransform')
      .mockResolvedValue([{ payload: payload(endpoint) }]);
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
    const { lookup } = dns;
    jest.spyOn(dns, 'lookup').mockImplementation(((host: string, options: any, cb: any) => {
      const fake = { 'public.test': '127.0.0.1', 'private.test': '0.0.0.0' }[host];
      if (!fake) {
        return lookup(host, options, cb);
      }
      return options.all ? cb(null, [{ address: fake, family: 4 }]) : cb(null, fake, 4);
    }) as any);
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
    expect(await send(endpoint())).toMatchObject({
      destination_response: ['[EACCES] :: Permission denied'],
      destination_response_status: [400],
    });
    expect(hits).toEqual([]);
  });

  it.each(['/redirect-literal', '/redirect-name'])(
    'refuses a redirect to a private address (%s)',
    async (path) => {
      expect(await send(`http://public.test:${port}${path}`)).toMatchObject({
        destination_response: ['[EACCES] :: Permission denied'],
        destination_response_status: [400],
      });
      expect(hits).toEqual([path]);
    },
  );

  it.each(['http', 'https'])('does not hand %s requests to a configured proxy', async (scheme) => {
    const name = `${scheme}_proxy`;
    const previous = process.env[name];
    process.env[name] = `http://127.0.0.1:${port}`;
    try {
      expect(await send(`${scheme}://0.0.0.0:${port}/internal`)).toMatchObject({
        destination_response: ['[EACCES] :: Permission denied'],
      });
      expect(hits).toEqual([]);
    } finally {
      if (previous === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = previous;
      }
    }
  });

  it('delivers to a public address', async () => {
    expect(await send(`http://public.test:${port}/ok`)).toMatchObject({
      destination_response: ['internal body'],
      destination_response_status: [200],
    });
  });

  it('refuses requests a destination makes while transforming, on the batch route', async () => {
    const results: any[] = [];
    jest.spyOn(EventTesterService as any, 'runDestTransform').mockImplementation(async () => {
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
