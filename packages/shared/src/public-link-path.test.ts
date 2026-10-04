import { expect, test } from 'bun:test';
import { parsePublicLinkPath, publicLinkPath } from './public-link-path';

test('public shell classification accepts only a complete literal readable Link path', () => {
  expect(parsePublicLinkPath('/ossie-team/onboarding/share/first-run')).toEqual({
    organizationSlug: 'ossie-team', projectSlug: 'onboarding', linkSlug: 'first-run',
  });
  for (const path of [
    '/', '/projects/01M42E8YCYWKP5FPFHHYAYC6XX', '/api/auth/session',
    '/ossie-team/onboarding/share', '/ossie-team/onboarding/share/first-run/',
    '/ossie-team/onboarding/share/first-run/editor', '/ossie-team/onboarding/share/first-run?edit=1',
    '/ossie-team/onboarding/share/%66irst-run', '/ossie-team/onboarding/share/first%2Frun',
    '/ossie-team/onboarding/share/First-run', '/ossie-team/onboarding/share/first--run',
    '/a/onboarding/share/first-run', '/ossie-team/../share/first-run',
    `/ossie-team/onboarding/share/${'a'.repeat(64)}`,
  ]) expect(parsePublicLinkPath(path)).toBeNull();
});

test('public URL construction preserves the frozen path and rejects path injection', () => {
  const path = { organizationSlug: 'original-team', projectSlug: 'original-project', linkSlug: 'first-run' };
  expect(publicLinkPath(path)).toBe('/original-team/original-project/share/first-run');
  expect(() => publicLinkPath({ ...path, linkSlug: 'first-run?editor=1' })).toThrow();
  expect(() => publicLinkPath({ ...path, organizationSlug: 'other/team' })).toThrow();
});
