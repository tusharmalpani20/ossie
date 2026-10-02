import { expect, test } from "bun:test";
import sharp from "sharp";
import { renderRedaction } from "./media-redaction";
test("redaction replaces selected fractional pixels with opaque black while preserving outside pixels", async () => {
    const input = await sharp({ create: { width: 9, height: 7, channels: 4, background: "#f753a4" } }).png().toBuffer();
    const result = await renderRedaction(input, { x: .13, y: .22, width: .32, height: .36 }, 100000);
    const output = await sharp(result.bytes).ensureAlpha().raw().toBuffer();
    expect([...output.subarray((1 * 9 + 1) * 4, (1 * 9 + 1) * 4 + 4)]).toEqual([0, 0, 0, 255]);
    expect([...output.subarray(0, 4)]).toEqual([247, 83, 164, 255]);
});
test("oriented JPEG, transparent pixels and subpixel regions produce clean lossless static output", async () => {
    const source = await sharp({ create: { width: 9, height: 7, channels: 4, background: { r: 77, g: 99, b: 123, alpha: .4 } } }).png().toBuffer();
    const result = await renderRedaction(source, { x: 0, y: 0, width: Number.MIN_VALUE, height: Number.MIN_VALUE }, 100000);
    const output = await sharp(result.bytes).ensureAlpha().raw().toBuffer();
    const before = await sharp(source).ensureAlpha().raw().toBuffer();
    expect([...output.subarray(0, 4)]).toEqual([0, 0, 0, 255]);
    expect(output.subarray(4)).toEqual(before.subarray(4));
    const pattern = Buffer.alloc(9 * 7 * 3);
    for (let y = 0; y < 7; y++)
        for (let x = 0; x < 9; x++)
            pattern.set([x * 20, y * 30, 120], (y * 9 + x) * 3);
    const jpeg = await sharp(pattern, { raw: { width: 9, height: 7, channels: 3 } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const oriented = await renderRedaction(jpeg, { x: 0, y: 0, width: .1, height: .1 }, 100000);
    expect([oriented.width, oriented.height]).toEqual([7, 9]);
    const expectedOriented = await sharp(jpeg).autoOrient().toColourspace("srgb").ensureAlpha().raw().toBuffer();
    expectedOriented.set([0, 0, 0, 255], 0);
    expect(await sharp(oriented.bytes).ensureAlpha().raw().toBuffer()).toEqual(expectedOriented);
    const metadata = await sharp(oriented.bytes).metadata();
    expect(metadata.format).toBe("png");
    expect(metadata.exif).toBeUndefined();
    expect(metadata.orientation).toBeUndefined();
    expect(metadata.icc).toBeUndefined();
    const expectedThumbnail = await sharp(oriented.bytes).resize({ width: 480, height: 360, fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    expect(oriented.thumbnail).toEqual(expectedThumbnail);
});
test.each(["gif", "webp"] as const)("every %s frame is redacted with lossless outside pixels and retained timeline", async (type) => {
    const width = 9, height = 7, pages = 3, delays = [70, 130, 220], loop = 3;
    const pixels = Buffer.alloc(width * height * pages * 4);
    for (let frame = 0; frame < pages; frame++)
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                const i = ((frame * height + y) * width + x) * 4;
                pixels.set([20 + frame * 65 + x, 35 + y * 12, 210 - frame * 40, x === 0 ? 0 : 255], i);
            }
    const input = sharp(pixels, { raw: { width, height: height * pages, channels: 4, pageHeight: height } });
    const source = await (type === "gif" ? input.gif({ delay: delays, loop, dither: 0, keepDuplicateFrames: true })
        : input.webp({ lossless: true, exact: true, delay: delays, loop })).toBuffer();
    const before = await sharp(source, { animated: true }).ensureAlpha().raw().toBuffer();
    const result = await renderRedaction(source, { x: .13, y: .22, width: .32, height: .36 }, 100000);
    const metadata = await sharp(result.bytes, { animated: true }).metadata();
    expect(metadata.pages).toBe(pages);
    expect(metadata.pageHeight).toBe(height);
    expect(metadata.delay).toEqual(delays);
    expect(metadata.loop).toBe(loop);
    expect(metadata.exif).toBeUndefined();
    expect(metadata.xmp).toBeUndefined();
    const output = await sharp(result.bytes, { animated: true }).ensureAlpha().raw().toBuffer();
    const expected = Buffer.from(before);
    for (let frame = 0; frame < pages; frame++)
        for (let y = 1; y < 5; y++)
            for (let x = 1; x < 5; x++)
                expected.set([0, 0, 0, 255], ((frame * height + y) * width + x) * 4);
    expect(output).toEqual(expected);
});
test("long frame delays split safely and identical outputs retain the visible timeline", async () => {
    const width = 9, height = 7;
    const pixels = Buffer.concat([Buffer.alloc(width * height * 3, 80), Buffer.alloc(width * height * 3, 170)]);
    const source = await sharp(pixels, { raw: { width, height: height * 2, channels: 3, pageHeight: height } }).webp({ lossless: true, delay: [70, 130], loop: 4 }).toBuffer();
    for (let offset = 12; offset + 8 <= source.length;) {
        const tag = source.toString("ascii", offset, offset + 4), size = source.readUInt32LE(offset + 4);
        if (tag === "ANMF") {
            source.writeUIntLE(100000, offset + 20, 3);
            break;
        }
        offset += 8 + size + size % 2;
    }
    const result = await renderRedaction(source, { x: .1, y: .1, width: .2, height: .2 }, 100000);
    const metadata = await sharp(result.bytes, { animated: true }).metadata();
    expect(metadata.delay).toEqual([100000, 130]);
    expect(metadata.loop).toBe(4);
    const entirely = await renderRedaction(source, { x: 0, y: 0, width: 1, height: 1 }, 100000);
    const decoded = await sharp(entirely.bytes, { animated: true }).ensureAlpha().raw().toBuffer();
    const expected = Buffer.alloc(decoded.length);
    for (let offset = 3; offset < expected.length; offset += 4)
        expected[offset] = 255;
    expect(decoded).toEqual(expected);
});
test("decoded/expanded/output bounds and malformed images fail without silently flattening", async () => {
    const source = await sharp({ create: { width: 9, height: 7, channels: 4, background: "red" } }).png().toBuffer();
    const region = { x: 0, y: 0, width: .2, height: .2 };
    await expect(renderRedaction(source, region, 100000, { maxDecodedBytes: 100, maxFrames: 1000, timeoutSeconds: 30 })).rejects.toMatchObject({ status: 422 });
    await expect(renderRedaction(source, region, 1)).rejects.toMatchObject({ status: 413 });
    await expect(renderRedaction(Buffer.from("not an image"), region, 100000)).rejects.toMatchObject({ status: 422 });
    const animated = await sharp(Buffer.alloc(9 * 14 * 3, 100), { raw: { width: 9, height: 14, channels: 3, pageHeight: 7 } }).gif({ delay: [100, 200], keepDuplicateFrames: true }).toBuffer();
    await expect(renderRedaction(animated, region, 100000, { maxDecodedBytes: 100000, maxFrames: 1, timeoutSeconds: 30 })).rejects.toMatchObject({ status: 422 });
});
test.each([1, 2, 3, 4, 5, 6, 7, 8])("EXIF %i animated WebP masks display coordinates on every frame without losing pixels or timing", async (orientation) => {
    const width = 9, height = 7, pixels = Buffer.alloc(width * height * 2 * 3);
    for (let frame = 0; frame < 2; frame++)
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++)
                pixels.set([x * 20, y * 30, 80 + frame * 100], ((frame * height + y) * width + x) * 3);
    const source = await sharp(pixels, { raw: { width, height: height * 2, channels: 3, pageHeight: height } })
        .webp({ lossless: true, exact: true, delay: [100, 200], loop: 3 }).withMetadata({ orientation }).toBuffer();
    const outputWidth = orientation >= 5 ? 7 : 9, outputHeight = orientation >= 5 ? 9 : 7;
    const unrotated = await sharp(source, { animated: true }).toColourspace("srgb").ensureAlpha().raw().toBuffer();
    const expectedFrames: Buffer[] = [];
    for (let frame = 0; frame < 2; frame++) {
        const page = unrotated.subarray(frame * width * height * 4, (frame + 1) * width * height * 4);
        const orientedPng = await sharp(page, { raw: { width, height, channels: 4 } }).png().withMetadata({ orientation }).toBuffer();
        const expected = await sharp(orientedPng).autoOrient().toColourspace("srgb").ensureAlpha().raw().toBuffer();
        for (let y = 0; y < 2; y++)
            for (let x = 0; x < 2; x++)
                expected.set([0, 0, 0, 255], (y * outputWidth + x) * 4);
        expectedFrames.push(expected);
    }
    const result = await renderRedaction(source, { x: 0, y: 0, width: .2, height: .2 }, 100000);
    expect([result.width, result.height]).toEqual([outputWidth, outputHeight]);
    expect(await sharp(result.bytes, { animated: true }).ensureAlpha().raw().toBuffer()).toEqual(Buffer.concat(expectedFrames));
    const metadata = await sharp(result.bytes, { animated: true }).metadata();
    expect(metadata.delay).toEqual([100, 200]);
    expect(metadata.loop).toBe(3);
    expect(metadata.orientation).toBeUndefined();
});
