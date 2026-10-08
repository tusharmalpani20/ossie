import { expect, test } from 'bun:test';
import { startupBindAddress, startupConfiguration, startupPort } from './startup-config';

test('production requires database and explicit HTTPS public origin', () => {
  for (const database of [undefined, '', '   ']) {
    expect(() => startupConfiguration({ NODE_ENV:'production', DATABASE_URL:database, PUBLIC_BASE_URL:'https://ossie.example' }))
      .toThrow('Set DATABASE_URL for production startup.');
  }
  for (const origin of [undefined, '', '   ', 'http://localhost:4000', 'http://ossie.example']) {
    expect(() => startupConfiguration({ NODE_ENV:'production', DATABASE_URL:'postgres://synthetic', PUBLIC_BASE_URL:origin })).toThrow();
  }
  expect(startupConfiguration({ NODE_ENV:'production', DATABASE_URL:'postgres://synthetic', PUBLIC_BASE_URL:'https://OSSIE.example:443/' }))
    .toEqual({databaseUrl:'postgres://synthetic',publicOrigin:'https://ossie.example'});
});

test('development preserves unconfigured scaffold and explicit loopback HTTP origins', () => {
  expect(startupConfiguration({})).toEqual({databaseUrl:undefined,publicOrigin:undefined});
  expect(startupConfiguration({ DATABASE_URL:'', PUBLIC_BASE_URL:' ' })).toEqual({databaseUrl:undefined,publicOrigin:undefined});
  for (const origin of ['http://localhost:4000','http://127.0.0.1:4000','http://[::1]:4000','https://ossie.example']) {
    expect(startupConfiguration({ PUBLIC_BASE_URL:origin+'/' }).publicOrigin).toBe(origin);
  }
  expect(() => startupConfiguration({ PUBLIC_BASE_URL:'http://ossie.example' })).toThrow('Use HTTPS for PUBLIC_BASE_URL outside local development.');
});

test('supplied public origins cannot silently discard credentials, routes or query fragments', () => {
  for (const origin of ['not a URL','ftp://ossie.example','https://reader:private@ossie.example',
    'https://ossie.example/portal','https://ossie.example/?tenant=private','https://ossie.example/#private',
    'https://ossie.example/portal/..','https://@ossie.example','https://ossie.example\\']) {
    try { startupConfiguration({ PUBLIC_BASE_URL:origin }); throw new Error('Expected rejection'); }
    catch (error) {
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe('PUBLIC_BASE_URL must be an HTTP(S) origin without credentials, path, query or fragment.');
      expect((error as Error).message).not.toContain(origin);
    }
  }
});


test('listener port validation retains defaults and rejects unusable values without disclosure', () => {
  expect(startupPort()).toBe(4000);
  expect(startupPort('')).toBe(4000);
  for (const [value, expected] of [['0',0],['4000',4000],['65535',65535]] as const) expect(startupPort(value)).toBe(expected);
  for (const value of ['synthetic-private-port','-1','1.5','65536','Infinity','NaN']) {
    expect(() => startupPort(value)).toThrow('PORT must be an integer from 0 to 65535.');
  }
});

test('bind address defaults to loopback and accepts explicit IP literals without resolution', () => {
  expect(startupBindAddress()).toBe('127.0.0.1');
  for (const address of ['127.0.0.1', '0.0.0.0', '192.0.2.10', '::1', '::', '2001:db8::1', '::ffff:127.0.0.1']) {
    expect(startupBindAddress(address)).toBe(address);
    expect(startupBindAddress(` ${address} `)).toBe(address);
  }
});

test('invalid bind values fail generically instead of falling back or exposing values', () => {
  for (const value of ['', ' ', 'localhost', 'synthetic-private-address', 'http://127.0.0.1',
    '127.0.0.1:4000', '[::1]', '[::1]:4000', 'fe80::1%synthetic-private-interface',
    '999.0.0.1', '127.000.0.1', 'x'.repeat(1000)]) {
    try { startupBindAddress(value); throw new Error('Expected rejection'); }
    catch (error) {
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe('SERVER_BIND_ADDRESS must be an IPv4 or IPv6 address without a port or zone identifier.');
      expect((error as Error).message).not.toContain('synthetic-private');
    }
  }
});
