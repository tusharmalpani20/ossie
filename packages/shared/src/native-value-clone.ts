import * as Y from 'yjs';

/** Clone visible native content, including formatting objects, without transplanting Yjs history. */
export function cloneNativeValue(value: unknown): unknown {
  if (value instanceof Y.XmlText) {
    const copy = new Y.XmlText();
    copy.applyDelta(structuredClone(value.toDelta()));
    return copy;
  }
  if (value instanceof Y.XmlElement) {
    const copy = new Y.XmlElement(value.nodeName);
    for (const [key, attribute] of Object.entries(value.getAttributes())) copy.setAttribute(key, structuredClone(attribute));
    copy.insert(0, value.toArray().map(child => cloneNativeValue(child) as Y.XmlElement | Y.XmlText));
    return copy;
  }
  if (value instanceof Y.XmlFragment) {
    const copy = new Y.XmlFragment();
    copy.insert(0, value.toArray().map(child => cloneNativeValue(child) as Y.XmlElement | Y.XmlText));
    return copy;
  }
  if (value instanceof Y.Text) return new Y.Text(value.toString());
  if (value instanceof Y.Array) {
    const copy = new Y.Array<unknown>();
    copy.insert(0, value.toArray().map(cloneNativeValue));
    return copy;
  }
  if (value instanceof Y.Map) return new Y.Map([...value.entries()].map(([key, entry]) => [key, cloneNativeValue(entry)]));
  return structuredClone(value);
}

