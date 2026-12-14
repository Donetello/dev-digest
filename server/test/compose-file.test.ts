import { describe, it, expect } from 'vitest';
import { parseComposeServices } from '../src/platform/compose-file.js';

describe('parseComposeServices', () => {
  it('reads services in file order, with image, build and depends_on as a list', () => {
    const text = [
      'services:',
      '  web:',
      '    build: .',
      '    depends_on:',
      '      - db',
      '      - cache',
      '  db:',
      '    image: postgres:16',
      '  cache:',
      '    image: redis:7',
    ].join('\n');
    expect(parseComposeServices(text)).toEqual([
      { name: 'web', hasImage: false, hasBuild: true, dependsOn: ['db', 'cache'] },
      { name: 'db', hasImage: true, hasBuild: false, dependsOn: [] },
      { name: 'cache', hasImage: true, hasBuild: false, dependsOn: [] },
    ]);
  });

  it('reads depends_on as a map', () => {
    const text = ['services:', '  web:', '    image: x', '    depends_on:', '      db:', '        condition: service_healthy', '  db:', '    image: pg'].join('\n');
    expect(parseComposeServices(text)[0]?.dependsOn).toEqual(['db']);
  });

  it('resolves << anchors (merge keys)', () => {
    const text = [
      'x-base: &base',
      '  image: node:22',
      '  depends_on: [db]',
      'services:',
      '  api:',
      '    <<: *base',
      '  db:',
      '    image: postgres',
    ].join('\n');
    expect(parseComposeServices(text)[0]).toEqual({ name: 'api', hasImage: true, hasBuild: false, dependsOn: ['db'] });
  });

  it('a service with build and image has both', () => {
    const text = ['services:', '  app:', '    image: me/app', '    build:', '      context: .'].join('\n');
    expect(parseComposeServices(text)).toEqual([{ name: 'app', hasImage: true, hasBuild: true, dependsOn: [] }]);
  });

  it('is [] without services, for broken YAML, and for a non-mapping', () => {
    expect(parseComposeServices('version: "3"\n')).toEqual([]);
    expect(parseComposeServices('services: [oops')).toEqual([]);
    expect(parseComposeServices('- a\n- b\n')).toEqual([]);
    expect(parseComposeServices('')).toEqual([]);
  });

  it('is [] for an alias bomb', () => {
    const lines = ['a0: &a0 [x, x, x, x, x, x, x, x, x, x]'];
    for (let i = 1; i < 10; i++) {
      const prev = `*a${i - 1}`;
      lines.push(`a${i}: &a${i} [${Array(10).fill(prev).join(', ')}]`);
    }
    lines.push('services:', '  web:', '    image: x', '    labels: *a9');
    expect(parseComposeServices(lines.join('\n'))).toEqual([]);
  });
});
