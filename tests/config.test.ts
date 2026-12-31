import { expect, test } from 'vitest';
import { readConfig, requireEmail } from '../src/server/config';

const gmail = { SMTP_HOST: 'smtp.gmail.com', SMTP_USER: 'me@gmail.com', SMTP_PASSWORD: 'abcd efgh ijkl mnop' };

test('Gmail needs only an address and app password, with or without its spaces', () => {
  expect(readConfig(gmail).email).toEqual({ host: 'smtp.gmail.com', port: 465, user: 'me@gmail.com', password: 'abcdefghijklmnop', from: 'Alfred <me@gmail.com>' });
});
test('email is optional in development, where links default to the dev address', () => {
  const config = readConfig({ SMTP_HOST: '' });
  expect(config.email).toBeNull();
  expect(config.appUrl).toBe('http://localhost:5173');
  expect(() => requireEmail(config)).not.toThrow();
});
test('production needs email settings and the app address', () => {
  expect(() => requireEmail(readConfig({ NODE_ENV: 'production' }))).toThrow(/SMTP_HOST.*APP_URL/s);
  expect(() => requireEmail(readConfig({ NODE_ENV: 'production', ...gmail }))).toThrow(/APP_URL/);
  expect(() => requireEmail(readConfig({ NODE_ENV: 'production', ...gmail, APP_URL: 'https://a.test/' }))).not.toThrow();
});
test('trims the app address and rejects a bad one', () => {
  expect(readConfig({ APP_URL: 'https://a.test/' }).appUrl).toBe('https://a.test');
  expect(() => readConfig({ APP_URL: 'a.test' })).toThrow(/APP_URL/);
});
test('half-finished email settings are an error, not silence', () => {
  expect(() => readConfig({ SMTP_HOST: 'smtp.gmail.com', SMTP_USER: 'me@gmail.com' })).toThrow(/SMTP_PASSWORD/);
  expect(() => readConfig({ SMTP_USER: 'me@gmail.com', SMTP_PASSWORD: 'x' })).toThrow(/SMTP_HOST/);
  expect(() => readConfig({ SMTP_HOST: 'localhost' })).toThrow(/EMAIL_FROM/);
});
