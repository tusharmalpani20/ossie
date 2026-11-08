import { expect, test } from 'bun:test';
import { selectTests, testFiles, testLane, validateTestFlags } from './test';

test('every discovered test belongs to exactly one lane, including tooling and operator fixtures', async () => {
  const files = await testFiles();
  const groups = ['fast', 'integration', 'browser', 'system'] as const;
  const assigned = groups.flatMap(lane => selectTests(files, lane, []));
  expect(new Set(assigned).size).toBe(files.length);
  expect(assigned.length).toBe(files.length);
  expect(selectTests(files, 'all', [])).toEqual(files);
  expect(files).toContain('packages/ui/build/font-license-notices.test.ts');
  expect(files).toContain('scripts/test.test.ts');
  expect(testLane('apps/portal/server/api.test.ts')).toBe('integration');
  expect(testLane('apps/portal/server/document-editor-chrome-mounted.test.ts')).toBe('browser');
  expect(testLane('apps/portal/server/keyboard-mounted.spec.tsx')).toBe('browser');
  expect(testLane('apps/portal/server/document-pdf-export.test.ts')).toBe('browser');
  expect(testLane('apps/portal/server/document-export-routes.test.ts')).toBe('browser');
  expect(testLane('apps/portal/server/document-export-current-sources.test.ts')).toBe('browser');
  expect(testLane('apps/portal/server/media-capacity-mounted.test.ts')).toBe('system');
  expect(testLane('apps/portal/server/backup-restore-live.test.ts')).toBe('system');
});

test('file filtering narrows the selected lane instead of also running its unfiltered files', () => {
  const files = ['apps/portal/server/api.test.ts', 'apps/portal/server/demo-theme-mounted.test.ts', 'apps/portal/src/demo-playback.test.ts'];
  expect(selectTests(files, 'browser', ['demo-theme'])).toEqual([files[1]!]);
  expect(selectTests(files, 'fast', ['demo-theme'])).toEqual([]);
  expect(selectTests(files, 'all', ['missing'])).toEqual([]);
  expect(() => validateTestFlags(['apps/portal/server/api.test.ts'])).toThrow('file filters before');
  expect(() => validateTestFlags(['--only-failures', 'api.test.ts'])).toThrow('file filters before');
  expect(() => validateTestFlags(['--parallel', 'api.test.ts'])).toThrow('file filters before');
  expect(() => validateTestFlags(['--bail', 'api.test.ts'])).toThrow('file filters before');
  expect(() => validateTestFlags(['--parallel', '2', '--bail', '1'])).not.toThrow();
  expect(() => validateTestFlags(['--test-name-pattern', 'keyboard', '--reporter=junit', '--reporter-outfile', '/tmp/results.xml'])).not.toThrow();
});
