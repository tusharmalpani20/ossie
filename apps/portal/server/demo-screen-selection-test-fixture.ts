import { expect } from 'bun:test';
import sharp from 'sharp';

// Only simulate response loss for an operation that has actually committed.
export function interruptFirstScreenSave(contentId: string) {
    let lost = false;
    return (request: Request, response: Response) => {
        if (lost || !response.ok || request.method !== 'POST' ||
            !new URL(request.url).pathname.startsWith(`/api/contents/${contentId}/demo-screen-operations/`)) return response;
        lost = true;
        return Response.json({ error: 'Response interrupted' }, { status: 503 });
    };
}

/** Select in a different order from the Library, recover a lost response and keep edits through dismissal. */
export async function reviewOrderedScreens({ browser, click, evaluate, evidence, origin, cookie, project, first, onFirstSaved }: {
    browser: (...args: string[]) => Promise<string>;
    click: (name: string) => Promise<void>;
    evaluate: (expression: string) => Promise<unknown>;
    evidence: string;
    origin: string;
    cookie: string;
    project: string;
    first: string;
    onFirstSaved: () => Promise<void>;
}) {
    const bytes = await sharp({ create: { width: 96, height: 56, channels: 4, background: 'gold' } }).png().toBuffer();
    const upload = await fetch(`${origin}/api/projects/${project}/media/uploads/${crypto.randomUUID()}?filename=second.png`, {
        method: 'POST', headers: { cookie, origin, 'content-type': 'image/png' }, body: bytes,
    });
    expect(upload.status).toBe(201);
    const second = (await upload.json()).asset.id as string;

    await click('Screenshot Use an image from this Project’s Media Library.');
    await browser('wait', '.replacement-media-row');
    await click('Select multiple');
    const choose = async (id:string) => {
        await browser('focus', `.replacement-media-row:has(img[src*="${id}"])`);
        await browser('press','Enter');
    };
    await choose(second); await choose(second);
    await choose(first); await choose(second);
    await click('Switch to single selection');
    await click('Keep editing');
    await browser('wait', '--fn', 'document.querySelectorAll("[role=dialog]").length===1 && document.getAnimations().every(animation=>animation.playState!=="running")');
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    await browser('screenshot', `${evidence}/selection-320.png`);
    await browser('set','viewport','1280','800');
    await browser('wait', '--fn', 'document.querySelectorAll(".replacement-selected-mark").length===2 && document.querySelector("[role=dialog]").getBoundingClientRect().width>800 && document.getAnimations().every(animation=>animation.playState!=="running")');
    await browser('screenshot', `${evidence}/selection-1280.png`);
    await click('Review (2)');
    await browser('wait', '#demo-new-title:not(:disabled)');
    expect(await evaluate("document.querySelector('#demo-new-title').value")).toContain('synthetic134');
    await browser('fill','#demo-new-alt','Describe first image');
    await click('Add and continue');
    await browser('wait', '--text', 'Screen insertion not confirmed');
    await browser('press','Escape');
    await click('Check Screen outcome');
    await browser('wait', '--text', 'Image 2 of 2');
    await browser('wait', '#demo-new-title:not(:disabled)');
    await onFirstSaved();
    expect(await evaluate("document.querySelector('#demo-new-alt').value")).toBe('');
    await browser('fill','#demo-new-alt','Describe second image');
    await browser('press','Escape');
    await click('Keep editing');
    await browser('wait','--fn','document.querySelectorAll("[role=dialog]").length===1');
    expect(await evaluate("document.querySelector('#demo-new-alt').value")).toBe('Describe second image');
    await browser('screenshot', `${evidence}/selection-review-1280.png`);
    await browser('find','role','button','click','--name','Add Screen','--exact');
    await browser('wait','--fn',"!document.querySelector('[role=dialog]')");
    return second;
}
