import { expect, test } from 'bun:test';
import { DocumentStepQualification, documentStepHalfVisible } from './document-step-qualification';

test('exposure uses half the full height and requires a visible nonzero intersection', () => {
    const full = { left: 0, top: 0, right: 200, bottom: 100 };
    expect(documentStepHalfVisible(full, { left: 0, top: 0, right: 100, bottom: 100 })).toBe(true);
    expect(documentStepHalfVisible(full, { left: 0, top: 0, right: 99, bottom: 100 })).toBe(true);
    expect(documentStepHalfVisible(full, { left: 0, top: 0, right: 200, bottom: 49 })).toBe(false);
    expect(documentStepHalfVisible({ ...full, bottom: 0 }, full)).toBe(false);
    expect(documentStepHalfVisible(full, { left: 300, top: 0, right: 400, bottom: 100 })).toBe(false);
});

test('a Step needs 1000 continuous milliseconds and an interruption restarts timing', () => {
    const qualification = new DocumentStepQualification();
    expect(qualification.sample('step', true, 0)).toBe(false);
    expect(qualification.sample('step', true, 999)).toBe(false);
    expect(qualification.delay('step', 999)).toBe(1);
    expect(qualification.sample('step', false, 999)).toBe(false);
    expect(qualification.delay('step', 999)).toBeNull();
    expect(qualification.sample('step', true, 1100)).toBe(false);
    expect(qualification.sample('step', true, 2099)).toBe(false);
    expect(qualification.sample('step', true, 2100)).toBe(true);
    expect(qualification.sample('step', true, 3100)).toBe(false);
});

test('hide, modal, mode or disposal reset pending time, while reached Steps stay deduplicated across modes', () => {
    const qualification = new DocumentStepQualification();
    qualification.sample('step-a', true, 0);
    qualification.sample('step-b', true, 500);
    qualification.reset();
    expect(qualification.sample('step-a', true, 1000)).toBe(false);
    expect(qualification.sample('step-a', true, 2000)).toBe(true);
    expect(qualification.slide('step-a')).toBe(false);
    expect(qualification.slide('step-b')).toBe(true);
    qualification.reset();
    expect(qualification.sample('step-b', true, 5000)).toBe(false);
    expect(qualification.slide('step-b')).toBe(false);
});
