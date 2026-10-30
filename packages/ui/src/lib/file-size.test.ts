import { expect, test } from 'bun:test';
import { formatFileSize } from './file-size';
test.each([
    [0, '0 B'], [1, '1 B'], [51, '51 B'], [1023, '1023 B'], [1024, '1.0 KiB'], [1025, '1.0 KiB'],
    [1536, '1.5 KiB'], [4403, '4.3 KiB'], [1048524, '1023.9 KiB'], [1048525, '1.0 MiB'],
    [1048575, '1.0 MiB'], [1048576, '1.0 MiB'], [1048577, '1.0 MiB'], [1572864, '1.5 MiB'],
    [26214400, '25.0 MiB'], [1073741823, '1.0 GiB'], [1073741824, '1.0 GiB'], [1099511627776, '1.0 TiB'], [Number.MAX_SAFE_INTEGER, '8.0 PiB'],
] as const)('%i bytes display as %s', (bytes, label) => { expect(formatFileSize(bytes)).toBe(label); });
test('invalid or fractional counts cannot masquerade as an empty file', () => {
    for (const bytes of [-1, NaN, Infinity, .5, Number.MAX_SAFE_INTEGER + 1])
        expect(() => formatFileSize(bytes)).toThrow(RangeError);
});
