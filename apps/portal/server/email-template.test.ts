import { expect, test } from 'bun:test';
import { renderAccountEmail } from './email-template';

test('invitation and reset HTML embed the approved octopus using Resend inline-attachment fields', async () => {
  const original = Buffer.from(await Bun.file(new URL('../../../packages/brand/assets/png/ossie-app-icon-lilac-128.png', import.meta.url)).arrayBuffer());
  for (const organization of ['Design & Research', undefined]) {
    const message = renderAccountEmail({ from: 'Ossie <sender@example.test>' }, 'person@example.test', 'https://ossie.example/preview', organization);
    expect(message.html).toContain('src="cid:ossie-octopus"');
    expect(message.html).toContain('width="64" height="64"');
    expect(message.attachments).toHaveLength(1);
    const image = message.attachments![0]!;
    expect(image).toMatchObject({ filename: 'ossie-octopus.png', content_id: 'ossie-octopus', content_type: 'image/png' });
    expect(Buffer.from(image.content, 'base64')).toEqual(original);
    expect(message.text).toContain('https://ossie.example/preview');
    expect(message.html.split('https://ossie.example/preview')).toHaveLength(2);
    expect(message.html).toContain('href="https://ossie.example/preview"');
    expect(message.text).not.toContain('cid:');
    expect(message.html).toContain(organization ? 'Design &amp; Research' : 'Reset your Ossie password');
  }
});
