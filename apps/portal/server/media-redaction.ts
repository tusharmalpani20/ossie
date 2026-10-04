import sharp, { type Sharp } from "sharp";
import { createHash } from "node:crypto";
import { validateDocumentCrop, type DocumentCrop } from "@ossie/shared";
import { ApiError } from "./core";
export type RedactionLimits = {
    maxDecodedBytes: number;
    maxFrames: number;
    timeoutSeconds: number;
};
export function redactionLimits(): RedactionLimits {
    const limits = {
        maxDecodedBytes: Number(Bun.env.MEDIA_REDACTION_MAX_DECODED_BYTES || 64 * 1024 * 1024),
        maxFrames: Number(Bun.env.MEDIA_REDACTION_MAX_FRAMES || 1000),
        timeoutSeconds: Number(Bun.env.MEDIA_REDACTION_TIMEOUT_SECONDS || 30),
    };
    if (limits.maxDecodedBytes < 4 || Object.values(limits).some(value => !Number.isSafeInteger(value) || value < 1))
        throw new Error("Redaction resource limits must be positive integers.");
    return limits;
}
const unavailable = () => new ApiError(422, "This screenshot cannot be safely rendered within this deployment's image limits.");
let rendering = false;
export async function inspectRedactionSource(bytes: Buffer, limits = redactionLimits()) {
    const metadata = await sharp(bytes, { animated: true, failOn: "warning", limitInputPixels: Math.floor(limits.maxDecodedBytes / 4) }).metadata();
    const pages = metadata.pages ?? 1, frameHeight = metadata.pageHeight ?? metadata.height;
    if (!metadata.width || !frameHeight || !Number.isSafeInteger(pages) || pages < 1 || pages > limits.maxFrames)
        throw unavailable();
    const swapped = [5, 6, 7, 8].includes(metadata.orientation ?? 0);
    const width = swapped ? frameHeight : metadata.width, height = swapped ? metadata.width : frameHeight;
    const delays = pages > 1 ? metadata.delay : undefined;
    if (pages > 1 && (!delays || delays.length !== pages || delays.some(delay => !Number.isSafeInteger(delay) || delay < 0 || delay > 0xffffff)))
        throw unavailable();
    // Sharp's encoder only accepts delays <=65535ms. Identical split pages are
    // safely coalesced by lossless WebP, retaining the visible timeline.
    const repetitions = delays?.map(delay => Math.max(1, Math.ceil(delay / 65535))) ?? [1];
    const expandedPages = repetitions.reduce((sum, count) => sum + count, 0);
    const decodedBytes = width * height * expandedPages * 4;
    if (!Number.isSafeInteger(decodedBytes) || decodedBytes > limits.maxDecodedBytes || expandedPages > limits.maxFrames)
        throw unavailable();
    return { width, height, pages, metadata, repetitions, expandedPages };
}
async function boundedOutput(pipeline: Sharp, maxBytes: number): Promise<Buffer> {
    const chunks: Buffer[] = [];
    let size = 0;
    try {
        for await (const value of pipeline) {
            const chunk = Buffer.from(value);
            size += chunk.length;
            if (size > maxBytes)
                throw new ApiError(413, "The generated image exceeds this deployment's media size limit.");
            chunks.push(chunk);
        }
        return Buffer.concat(chunks, size);
    }
    finally {
        pipeline.destroy();
    }
}
/** Exact per-frame EXIF transforms avoid Sharp's multi-page 90-degree limitation. */
export function orientFrames(pixels: Buffer, width: number, height: number, pages: number, orientation: number) {
    if (orientation < 2 || orientation > 8)
        return pixels;
    const output = Buffer.alloc(pixels.length), outputWidth = orientation >= 5 ? height : width;
    for (let frame = 0; frame < pages; frame++)
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                let dx = x, dy = y;
                switch (orientation) {
                    case 2:
                        dx = width - 1 - x;
                        break;
                    case 3:
                        dx = width - 1 - x;
                        dy = height - 1 - y;
                        break;
                    case 4:
                        dy = height - 1 - y;
                        break;
                    case 5:
                        dx = y;
                        dy = x;
                        break;
                    case 6:
                        dx = height - 1 - y;
                        dy = x;
                        break;
                    case 7:
                        dx = height - 1 - y;
                        dy = width - 1 - x;
                        break;
                    case 8:
                        dx = y;
                        dy = width - 1 - x;
                        break;
                }
                const source = ((frame * height + y) * width + x) * 4;
                const destination = (frame * width * height + dy * outputWidth + dx) * 4;
                output.set(pixels.subarray(source, source + 4), destination);
            }
    return output;
}
/** Source pixels are decoded once; every selected frame pixel is replaced, never filtered. */
export async function renderRedaction(bytes: Buffer, region: DocumentCrop, maxOutputBytes: number, limits = redactionLimits()) {
    validateDocumentCrop(region);
    if (!Number.isSafeInteger(maxOutputBytes) || maxOutputBytes < 1)
        throw new Error("Choose a positive generated media bound.");
    if (rendering)
        throw new ApiError(503, "Image rendering is busy. Retry this reviewed operation later.");
    rendering = true;
    try {
        const source = await inspectRedactionSource(bytes, limits);
        const decoded = await sharp(bytes, { animated: true, failOn: "warning", limitInputPixels: Math.floor(limits.maxDecodedBytes / 4) })
            .toColourspace("srgb").ensureAlpha().timeout({ seconds: limits.timeoutSeconds }).raw().toBuffer({ resolveWithObject: true });
        if (decoded.info.width !== source.metadata.width || decoded.info.height !== (source.metadata.pageHeight ?? source.metadata.height)! * source.pages || decoded.info.channels !== 4
            || decoded.data.length !== source.width * source.height * source.pages * 4)
            throw unavailable();
        const framePixels = orientFrames(decoded.data, decoded.info.width, decoded.info.height / source.pages, source.pages, source.metadata.orientation ?? 1);
        const left = Math.floor(region.x * source.width), top = Math.floor(region.y * source.height);
        const right = Math.min(source.width, Math.max(left + 1, Math.ceil((region.x + region.width) * source.width)));
        const bottom = Math.min(source.height, Math.max(top + 1, Math.ceil((region.y + region.height) * source.height)));
        for (let frame = 0; frame < source.pages; frame++)
            for (let y = top; y < bottom; y++)
                for (let x = left; x < right; x++) {
                    const index = ((frame * source.height + y) * source.width + x) * 4;
                    framePixels[index] = 0;
                    framePixels[index + 1] = 0;
                    framePixels[index + 2] = 0;
                    framePixels[index + 3] = 255;
                }
        const frameBytes = source.width * source.height * 4;
        const pixels = source.expandedPages === source.pages ? framePixels : Buffer.alloc(frameBytes * source.expandedPages);
        const delay: number[] = [];
        let destination = 0;
        for (let frame = 0; frame < source.pages; frame++) {
            let remaining = source.metadata.delay?.[frame] ?? 0;
            for (let piece = 0; piece < source.repetitions[frame]!; piece++) {
                if (pixels !== framePixels)
                    framePixels.copy(pixels, destination * frameBytes, frame * frameBytes, (frame + 1) * frameBytes);
                const duration = Math.min(remaining, 65535);
                delay.push(duration);
                remaining -= duration;
                destination++;
            }
        }
        const pipeline = sharp(pixels, { raw: { width: source.width, height: source.height * source.expandedPages,
                channels: 4, ...(source.pages > 1 ? { pageHeight: source.height } : {}) } }).timeout({ seconds: limits.timeoutSeconds });
        const output = await boundedOutput(source.pages > 1
            ? pipeline.webp({ lossless: true, exact: true, delay, loop: source.metadata.loop ?? 0 }) : pipeline.png(), maxOutputBytes);
        // Build previews solely from the already redacted derivative, never the source.
        const thumbnail = await boundedOutput(sharp(output, { page: 0, pages: 1, failOn: "warning" }).resize({ width: 480, height: 360,
            fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).timeout({ seconds: limits.timeoutSeconds }), maxOutputBytes);
        return { bytes: output, thumbnail, width: source.width, height: source.height,
            mimeType: source.pages > 1 ? "image/webp" : "image/png", sha256: createHash("sha256").update(output).digest("hex") };
    }
    catch (error) {
        if (error instanceof ApiError)
            throw error;
        throw unavailable();
    }
    finally {
        rendering = false;
    }
}
