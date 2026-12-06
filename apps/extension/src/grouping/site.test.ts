import { describe, expect, it } from 'vitest';
import {
  colorFor,
  GROUP_COLORS,
  isExcluded,
  isOurTitle,
  siteOf,
  TITLE_PREFIX,
  titleFor,
  WATERMARK,
} from './site';

describe('siteOf', () => {
  it.each([
    ['https://mail.google.com/mail/u/0', 'mail.google.com'],
    ['https://google.com/search', 'google.com'],
    ['https://www.google.com/search', 'google.com'],
    ['https://www.bbc.co.uk/news', 'bbc.co.uk'],
    ['https://www.eu.example.com/', 'eu.example.com'],
    ['http://localhost:5173/', 'localhost'],
    ['http://127.0.0.1:8080', '127.0.0.1'],
    ['http://[::1]:3000/', '::1'],
    ['https://foo.github.io', 'foo.github.io'],
    ['https://docs.foo.github.io', 'docs.foo.github.io'],
  ])('keys %s on %s by subdomain', (url, key) => {
    expect(siteOf(url, 'subdomain')?.key).toBe(key);
  });

  it.each([
    ['https://mail.google.com/mail/u/0', 'google.com'],
    ['https://www.bbc.co.uk/news', 'bbc.co.uk'],
    ['http://localhost:5173/', 'localhost'],
    ['http://127.0.0.1:8080', '127.0.0.1'],
    ['http://[::1]:3000/', '::1'],
    ['https://foo.github.io', 'foo.github.io'],
    ['https://docs.foo.github.io', 'foo.github.io'],
  ])('keys %s on %s by domain', (url, key) => {
    expect(siteOf(url, 'domain')?.key).toBe(key);
  });

  it('preserves the full hostname alongside the domain key for exclusion matching', () => {
    expect(siteOf('https://mail.google.com/mail/u/0', 'domain')).toEqual({
      key: 'google.com',
      hostname: 'mail.google.com',
    });
  });

  it.each(['chrome://newtab/', 'about:blank', 'file:///srv/a.txt', 'http://', undefined])(
    'leaves %s alone',
    url => {
      expect(siteOf(url, 'subdomain')).toBeUndefined();
      expect(siteOf(url, 'domain')).toBeUndefined();
    },
  );
});

describe('titleFor', () => {
  it('drops the public suffix in the name style', () => {
    expect(titleFor('bbc.co.uk', 'name')).toBe(`🐟 bbc${WATERMARK}`);
    expect(titleFor('localhost', 'name')).toBe(`🐟 localhost${WATERMARK}`);
    expect(titleFor('10.0.0.1', 'name')).toBe(`🐟 10.0.0.1${WATERMARK}`);
  });

  it('names a private-suffix site by its own label', () => {
    expect(titleFor('alice.github.io', 'name')).toBe(`🐟 alice${WATERMARK}`);
  });

  it('keeps the subdomain in both styles', () => {
    expect(titleFor('mail.google.com', 'name')).toBe(`🐟 mail.google${WATERMARK}`);
    expect(titleFor('mail.google.com', 'domain')).toBe(`🐟 mail.google.com${WATERMARK}`);
    expect(titleFor('news.bbc.co.uk', 'name')).toBe(`🐟 news.bbc${WATERMARK}`);
  });

  it('keeps the registrable domain in the domain style', () => {
    expect(titleFor('bbc.co.uk', 'domain')).toBe(`🐟 bbc.co.uk${WATERMARK}`);
  });

  it('marks the title as ours by the exact zero-width watermark, never by the fish', () => {
    // Existing browser groups carry this exact suffix; changing it orphans them.
    expect(WATERMARK).toBe('\u200B\u200C\u200D\u2060');
    expect(isOurTitle(titleFor('a.com', 'name'))).toBe(true);
    expect(isOurTitle('a')).toBe(false);
    expect(isOurTitle(`${TITLE_PREFIX}a`)).toBe(false);
    expect(isOurTitle(undefined)).toBe(false);
  });
});

describe('colorFor', () => {
  it('gives a site the same Chrome colour every time', () => {
    expect(colorFor('github.com')).toBe(colorFor('github.com'));
    expect(GROUP_COLORS).toContain(colorFor('github.com'));
  });

  it('spreads sites across the colours', () => {
    const colors = new Set(
      [
        'google.com',
        'github.com',
        'bbc.co.uk',
        'example.org',
        'reddit.com',
        'x.com',
        'nytimes.com',
      ].map(colorFor),
    );
    expect(colors.size).toBeGreaterThan(3);
  });
});

describe('isExcluded', () => {
  const site = (hostname: string) => ({ key: hostname, hostname });

  it('covers the entry and its subdomains, not lookalikes', () => {
    expect(isExcluded(site('google.com'), ['google.com'])).toBe(true);
    expect(isExcluded(site('mail.google.com'), ['google.com'])).toBe(true);
    expect(isExcluded(site('notgoogle.com'), ['google.com'])).toBe(false);
    expect(isExcluded(site('google.com'), ['mail.google.com'])).toBe(false);
  });

  it('matches against hostname rather than the domain group key', () => {
    expect(
      isExcluded({ key: 'google.com', hostname: 'mail.google.com' }, ['mail.google.com']),
    ).toBe(true);
    expect(
      isExcluded({ key: 'google.com', hostname: 'docs.google.com' }, ['mail.google.com']),
    ).toBe(false);
  });
});
