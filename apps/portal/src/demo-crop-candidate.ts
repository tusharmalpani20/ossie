import { documentCropProjection, validateDocumentCrop, type DocumentCrop } from '@ossie/shared';
export type DemoCropFields = Record<'x' | 'y' | 'width' | 'height', string>;
const keys = ['x', 'y', 'width', 'height'] as const;
const full = {x:0,y:0,width:1,height:1};

/** Display full literal percentages; opening the fallback must never round a saved crop. */
export function demoCropFields(crop: DocumentCrop | null): DemoCropFields {
  const value = crop ?? full;
  return {x:String(value.x*100),y:String(value.y*100),width:String(value.width*100),height:String(value.height*100)};
}

/** Parse a local proposal only. Clear absence and unchanged native fractions stay literal. */
export function demoCropFromFields(fields: DemoCropFields, source: {width:number;height:number}, original: DocumentCrop|null = null): {
  crop: DocumentCrop|null; invalid: Partial<Record<keyof DemoCropFields,string>>;
} {
  const invalid: Partial<Record<keyof DemoCropFields,string>> = {};
  const originalFields = demoCropFields(original), value = {...full};
  for (const key of keys) {
    const text = fields[key].trim();
    // Number alone accepts hexadecimal and an empty string as valid percentages.
    const percent = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text) ? Number(text) : NaN;
    const position = key==='x'||key==='y';
    if (!Number.isFinite(percent) || percent<0 || percent>100 || (position ? percent===100 : percent===0)) {
      invalid[key] = position ? 'Use a percentage from 0 up to, but below, 100.' : 'Use a percentage above 0 and up to 100.';
    }
    // A multiplication/division round trip is not exact for every IEEE-754 value.
    value[key] = fields[key]===originalFields[key] ? (original ?? full)[key] : percent/100;
  }
  if (Object.keys(invalid).length) return {crop:null,invalid};
  if (value.x+value.width>1) invalid.width='Keep left plus width at or below 100%.';
  if (value.y+value.height>1) invalid.height='Keep top plus height at or below 100%.';
  if (Object.keys(invalid).length) return {crop:null,invalid};
  if (![source.width,source.height].every(n=>Number.isSafeInteger(n)&&n>0&&n<=32768) || !documentCropProjection(source,value)) {
    invalid.width=invalid.height='Choose a crop with a previewable size.';
    return {crop:null,invalid};
  }
  try { validateDocumentCrop(value); }
  catch { return {crop:null,invalid:{width:'Keep the crop inside the source screenshot.',height:'Keep the crop inside the source screenshot.'}}; }
  if (original===null && keys.every(key=>fields[key]===originalFields[key])) return {crop:null,invalid};
  return {crop:value,invalid};
}
