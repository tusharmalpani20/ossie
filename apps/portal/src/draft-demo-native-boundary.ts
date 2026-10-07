import { frozenDemoNativeValue, nativeTextNoteBoundary } from "./draft-demo-text-note-boundary";
import {materializeDemoCardScreen} from '@ossie/shared';
import * as Y from "yjs";

function identity(value: Y.AbstractType<any>) {
  return value._item ? [value._item.id.client, value._item.id.clock] : null;
}
function identityItem(item: Y.Item | undefined) {
  return item ? [item.id.client, item.id.clock] : null;
}
function runs(value: Y.AbstractType<any>) {
  const result: { client: number; clock: number; length: number }[] = [];
  for (let item = value._start; item; item = item.right) {
    if (item.deleted || !item.countable) continue;
    const last = result.at(-1);
    if (
      last &&
      last.client === item.id.client &&
      last.clock + last.length === item.id.clock
    )
      last.length += item.length;
    else
      result.push({
        client: item.id.client,
        clock: item.id.clock,
        length: item.length,
      });
  }
  return result;
}
function pointBoundary(value: unknown, hidden: boolean) {
  if (
    !(value instanceof Y.Map) ||
    value.size !== 2 ||
    !value.has("x") ||
    !value.has("y")
  )
    throw new Error("Invalid Guide point containers");
  return {
    identity: identity(value),
    ...(hidden
      ? {
          coordinates: ["x", "y"].map((key) => {
            const item = value._map.get(key);
            return {
              key,
              value: value.get(key),
              item: item ? [item.id.client, item.id.clock] : null,
            };
          }),
        }
      : {}),
  };
}
function bodyBoundary(value: unknown) {
  // Historical empty scalars are read-only until trusted room-load preparation.
  if (value === "") return { legacyEmpty: true };
  if (!(value instanceof Y.Text) || value instanceof Y.XmlText)
    throw new Error("Invalid Guide body container");
  return { identity: identity(value) };
}
function destinationBoundary(value: unknown) {
  if (!(value instanceof Y.Map)) throw new Error("Invalid Guide destination");
  return {
    value: retained(value),
    ownership: [...value.keys()].sort().map((key) => {
      const item = value._map.get(key);
      return [key, item ? [item.id.client, item.id.clock] : null];
    }),
  };
}
function retainedGuide(map: Y.Map<unknown>) {
  return {
    value: retained(map),
    appearanceOwnership: ["bubblePlacement", "pointerVisible"].map((key) => [key, identityItem(map._map.get(key))]),
    scalarOwnership: [...map]
      .filter(([, value]) => !(value instanceof Y.AbstractType))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key]) => [key, identityItem(map._map.get(key))]),
  };
}
function retained(value: unknown): unknown {
  if(value instanceof Y.XmlFragment||value instanceof Y.XmlText)return frozenDemoNativeValue(value);
  if (value instanceof Y.Map)
    return {
      identity: identity(value),
      entries: [...value]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, child]) => [
          key,
          key === "point" ? pointBoundary(child, true) : retained(child),
        ]),
    };
  if (value instanceof Y.Text || value instanceof Y.Array)
    return {
      identity: identity(value),
      value: value.toJSON(),
      runs: runs(value),
    };
  return value;
}
/** CTA structured fields never enter native history, including tombstoned map keys. */
function frozenCtaValue(value:unknown):unknown {
  if(value instanceof Y.Map)return {identity:identity(value),fields:[...value._map].sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>({key,item:identityItem(item),deleted:item.deleted,value:frozenCtaValue(value.get(key))}))};
  if(value instanceof Y.Text){
    const items:{client:number;clock:number;length:number;deleted:boolean}[]=[];
    for(let item=value._start;item;item=item.right){const last=items.at(-1);if(last&&last.client===item.id.client&&last.clock+last.length===item.id.clock&&last.deleted===item.deleted)last.length+=item.length;else items.push({client:item.id.client,clock:item.id.clock,length:item.length,deleted:item.deleted});}
    return {identity:identity(value),value:value.toDelta(),items};
  }
  if(value instanceof Y.AbstractType)throw Error("Invalid CTA native container");
  return value;
}
function ctaBoundary(map:Y.Map<unknown>,hidden:boolean){
  if(typeof map.get('screenId')!=='string'||typeof map.get('deleted')!=='boolean')throw Error('Invalid CTA owner');
  return {map:identity(map),fields:[...map._map].sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>{
    const value=map.get(key),label=key==='title'||key==='accessibleText';
    if(label&&(!(value instanceof Y.Text)||value instanceof Y.XmlText))throw Error('Invalid CTA label container');
    return {key,item:identityItem(item),deleted:item.deleted,value:label&&!hidden?{identity:identity(value as Y.Text)}:frozenCtaValue(value)};
  })};
}

/** Active labels can be corrected by Undo. Membership, containers and hidden ownership cannot. */
export function nativeDemoBoundary(doc: Y.Doc) {
  const root = doc.getMap("draft"),
    chapters = root.get("chapters"),
    screens = root.get("screens"),
    overlays = root.get("overlays"),
    chapterOrder = root.get("chapterOrder");
  if (
    !(chapters instanceof Y.Map) ||
    !(screens instanceof Y.Map) ||
    !(overlays instanceof Y.Map)
  )
    return null;
  if (!(chapterOrder instanceof Y.Array)) throw new Error("Invalid Demo order");
  const visibleNativeOverlays=new Set<string>();
  const visibleNativeScreens=new Set<string>();
  for(const chapterId of chapterOrder.toArray()){
    const chapter=chapters.get(chapterId);
    if(!(chapter instanceof Y.Map)||chapter.get('deleted')===true||!(chapter.get('screenOrder') instanceof Y.Array))continue;
    for(const screenId of (chapter.get('screenOrder') as Y.Array<string>).toArray()){
      const screen=screens.get(screenId);
      if(!(screen instanceof Y.Map)||screen.get('deleted')===true||!(screen.get('overlayOrder') instanceof Y.Array))continue;
      visibleNativeScreens.add(screenId);
      for(const id of (screen.get('overlayOrder') as Y.Array<string>).toArray()){
        const overlay=overlays.get(id);
        if(overlay instanceof Y.Map&&(overlay.get('type')==='cta'||overlay.get('type')==='text')&&overlay.get('deleted')===false&&overlay.get('screenId')===screenId)visibleNativeOverlays.add(id);
      }
    }
  }
  const hiddenOverlays = new Set<string>();
  for (const map of screens.values()) {
    if (map instanceof Y.Map && map.get("deleted") === true) {
      const order = map.get("overlayOrder");
      if (!(order instanceof Y.Array))
        throw new Error("Invalid hidden Screen overlay order");
      for (const id of order.toArray()) hiddenOverlays.add(id);
    }
  }
  for (const [id, map] of overlays) {
    if (!(map instanceof Y.Map) || map.get("id") !== id)
      throw new Error("Invalid Guide identity");
    if (
      map.has("deleted") !== map.has("screenId") ||
      (map.has("deleted") &&
        (typeof map.get("deleted") !== "boolean" ||
          typeof map.get("screenId") !== "string"))
    )
      throw new Error("Invalid managed Guide owner");
    if (map.get("deleted") === true) hiddenOverlays.add(id);
  }
  return {
    collectionIdentities: {
      chapters: identity(chapters),
      screens: identity(screens),
      overlays: identity(overlays),
    },
    chapterOrder: {
      identity: identity(chapterOrder),
      ids: chapterOrder.toArray(),
      ownership: runs(chapterOrder),
    },
    chapters: [...chapters]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, map]) => {
        if (
          !(map instanceof Y.Map) ||
          map.get("id") !== id ||
          !(map.get("title") instanceof Y.Text) ||
          !(map.get("screenOrder") instanceof Y.Array)
        )
          throw new Error("Invalid Chapter containers");
        const order = map.get("screenOrder") as Y.Array<string>;
        return {
          id,
          map: identity(map),
          title: identity(map.get("title") as Y.Text),
          managed: map.has("deleted"),
          deleted: map.get("deleted"),
          hidden: map.get("deleted") === true ? retained(map) : undefined,
          order: identity(order),
          ids: order.toArray(),
          ownership: runs(order),
        };
      }),
    screens: [...screens]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, map]) => {
        if (!(map instanceof Y.Map)) throw new Error("Invalid Screen");
        const title = map.get("title"),
          alt = map.get("altText"),
          order = map.get("overlayOrder");
        if(map.has('cardKind')){
          materializeDemoCardScreen(id,map,overlays);
          return {
            id,map:identity(map),title:identity(title as Y.Text),order:identity(order as Y.Array<string>),
            ids:(order as Y.Array<string>).toArray(),ownership:runs(order as Y.Array<string>),managed:true,deleted:map.get('deleted'),
            cardKind:{value:map.get('cardKind'),item:identityItem(map._map.get('cardKind'))},
            lifecycleItem:identityItem(map._map.get('deleted')),
            // Live prose may change inside its original XML root. Retained
            // cards, including children of hidden Chapters, freeze all XML.
            body:{item:identityItem(map._map.get('body')),value:visibleNativeScreens.has(id)?{identity:identity(map.get('body') as Y.XmlFragment)}:frozenDemoNativeValue(map.get('body'))},
            hidden:!visibleNativeScreens.has(id)?retained(map):undefined,
          };
        }
        if (
          !(title instanceof Y.Text) ||
          !(alt instanceof Y.Text) ||
          !(order instanceof Y.Array) ||
          map.get("id") !== id ||
          typeof map.get("assetId") !== "string" ||
          typeof map.get("width") !== "number" ||
          typeof map.get("height") !== "number" ||
          map.get("fit") !== "contain"
        )
          throw new Error("Invalid Screen containers");
        return {
          id,
          map: identity(map),
          title: identity(title),
          alt: identity(alt),
          order: identity(order),
          ids: order.toArray(),
          ownership: runs(order),
          managed: map.has("deleted"),
          deleted: map.get("deleted"),
          assetId: map.get("assetId"),
          width: map.get("width"),
          height: map.get("height"),
          fit: map.get("fit"),
          crop: { present: map.has('crop'), value: map.get('crop'), item: identityItem(map._map.get('crop')) },
          hidden: map.get("deleted") === true ? retained(map) : undefined,
        };
      }),
    overlays: [...overlays]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, map]) => {
        if (!(map instanceof Y.Map)) throw new Error("Invalid Guide");
        if(map.get('type')==='text')return {id,note:nativeTextNoteBoundary(map,!visibleNativeOverlays.has(id))};
        if(map.get('type')==='cta')return {id,cta:ctaBoundary(map,!visibleNativeOverlays.has(id))};
        // Active coordinates, body characters and labels support actor Undo; containers,
        // destinations and hidden coordinate ownership remain frozen.
        return {
          id,
          map: identity(map),
          hidden: hiddenOverlays.has(id) ? retainedGuide(map) : undefined,
          fields: [...map]
            .filter(([key]) => key !== "bubblePlacement" && key !== "pointerVisible")
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, value]) => [
              key,
              key === "screenId" || key === "deleted"
                ? { value, item: identityItem(map._map.get(key)) }
                : key === "point"
                  ? pointBoundary(value, hiddenOverlays.has(id))
                  : key === "body"
                    ? bodyBoundary(value)
                    : key === "destination"
                      ? destinationBoundary(value)
                      : value instanceof Y.Text
                        ? { identity: identity(value) }
                        : retained(value),
            ]),
        };
      }),
  };
}
