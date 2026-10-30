const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'] as const;
/** Binary units, with exact sub-KiB counts and one decimal for larger files. */
export function formatFileSize(bytes: number): string {
    if (!Number.isSafeInteger(bytes) || bytes < 0)
        throw new RangeError('File size must be a non-negative safe integer.');
    if (bytes < 1024)
        return `${bytes} B`;
    let value = bytes, unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit++;
    }
    // Promote a rounded boundary rather than label it as 1024.0 of a smaller unit.
    if (Number(value.toFixed(1)) >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit++;
    }
    return `${value.toFixed(1)} ${units[unit]}`;
}
