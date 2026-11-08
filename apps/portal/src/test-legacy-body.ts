import * as Y from 'yjs';

/** Seed an old saved rich body explicitly; current constructors start as Markdown. */
export function legacyParagraph(body: Y.XmlFragment): Y.XmlElement {
  const node = body.get(0);
  if (!(node instanceof Y.XmlElement) || body.length !== 1) throw Error('Expected one body source');
  if (node.nodeName === 'paragraph') return node;
  if (node.nodeName !== 'markdown' || node.toString() !== '<markdown></markdown>')
    throw Error('Legacy fixture must start from an empty Markdown body');
  const paragraph = new Y.XmlElement('paragraph');
  body.delete(0, body.length);
  body.insert(0, [paragraph]);
  return paragraph;
}
