import { useRef, useState, type ComponentProps } from 'react';
import { ArrowUpRight, Check, Crop, EyeOff, Highlighter, RotateCcw, Square, Trash2, X } from 'lucide-react';
import { AnnotationStage } from '@ossie/ui/components/annotation-stage';
import { CropStage } from '@ossie/ui/components/crop-stage';
import { IconButton } from '@ossie/ui/components/icon-button';
import { Input } from '@ossie/ui/components/input';
import { sourcePoint, type Point, type Rectangle } from '@ossie/ui/lib/annotation-geometry';
import working from '@ossie/brand/generated/ossie-pop/animated/ossie-working-animated.svg';
import workingStill from '@ossie/brand/generated/ossie-pop/states/ossie-working.svg';
import resting from '@ossie/brand/generated/ossie-pop/animated/ossie-resting-animated.svg';
import restingStill from '@ossie/brand/generated/ossie-pop/states/ossie-resting.svg';
import './markup.css';

type Mark = ComponentProps<typeof AnnotationStage>['annotations'][number];
type Pen = Exclude<Mark['type'], 'blur'>;
type Tool = Pen | 'crop' | 'redact';
type Color = 'primary' | 'highlight' | undefined;

const sample = '/example/media/asset-1.webp';
const source = { width: 2240, height: 1260 };
const full = { x: 0, y: 0, width: 1, height: 1 };
const starter: Mark = {
  id: 'trail', type: 'arrow', label: 'Start here', color: 'primary',
  x: .62, y: .73, endX: .34, endY: .80,
};
const tools = [
  ['highlight', 'Highlight', Highlighter], ['arrow', 'Arrow', ArrowUpRight], ['box', 'Box', Square],
  ['redact', 'Redact', EyeOff], ['crop', 'Crop', Crop],
] as const;
const colors = [['primary', 'Purple'], ['highlight', 'Gold'], [undefined, 'Ink']] as const;

function stamp(id: string, tool: Pen, point: Point, view: Rectangle, color: Color): Mark {
  const width = view.width * .20, height = view.height * .15;
  const x = Math.max(view.x, Math.min(point.x - width / 2, view.x + view.width - width));
  const y = Math.max(view.y, Math.min(point.y - height / 2, view.y + view.height - height));
  const base = { id, label: '', color };
  if (tool === 'arrow') {
    // Leave room for both endpoint handles and the move handle on narrow screens.
    const length = view.width * .28;
    const left = point.x > view.x + view.width / 2;
    const above = point.y > view.y + view.height / 2;
    return { ...base, type: tool, x: point.x + (left ? -length : length), y: point.y + (above ? -height : height), endX: point.x, endY: point.y };
  }
  return { ...base, type: tool, x, y, width, height };
}

// Only the stock example is ever loaded. Paint into an in-memory copy so
// moving an annotation or changing the crop can't reveal a redacted region.
function cover(image: HTMLImageElement, rect: Rectangle) {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.drawImage(image, 0, 0);
  const x = Math.floor(rect.x * source.width), y = Math.floor(rect.y * source.height);
  context.fillRect(x, y, Math.ceil((rect.x + rect.width) * source.width) - x, Math.ceil((rect.y + rect.height) * source.height) - y);
  return canvas.toDataURL();
}

export function Markup() {
  const [tool, setTool] = useState<Tool>('arrow');
  const [image, setImage] = useState(sample);
  const [marks, setMarks] = useState<Mark[]>([starter]);
  const [selected, setSelected] = useState<string | null>(starter.id);
  const [crop, setCrop] = useState<Rectangle>();
  const [region, setRegion] = useState<Rectangle | null>(null);
  const [color, setColor] = useState<Color>('primary');
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const nextId = useRef(0);
  const picture = useRef<HTMLDivElement>(null);
  const origin = useRef<Point | null>(null);
  const previousMarks = useRef(marks);
  const previousRegion = useRef(region);
  const current = marks.find(mark => mark.id === selected);
  const view = crop ?? full;
  const framing = tool === 'crop' || tool === 'redact';
  const tooSmall = tool === 'crop' && region && (region.width < .08 || region.height < .08);
  const callout = current && {
    x: ((current.type === 'arrow' ? current.x : current.x + current.width / 2) - view.x) / view.width,
    y: (current.y - view.y) / view.height,
  };

  function choose(next: Tool) {
    if (framing !== (next === 'crop' || next === 'redact')) setLoaded(false);
    setTool(next);
    setSelected(null);
    setRegion(next === 'crop' ? crop ?? { x: .04, y: .22, width: .46, height: .70 }
      : next === 'redact' ? { x: .05, y: .33, width: .40, height: .14 } : null);
  }

  function finishFraming() {
    choose('highlight');
    requestAnimationFrame(() => stage.current?.focus());
  }

  function apply() {
    if (!region || !loaded || tooSmall) return;
    if (tool === 'redact') {
      const original = picture.current?.querySelector('img');
      const copy = original && cover(original, region);
      if (!copy) return setFailed(true);
      setImage(copy);
    } else setCrop(region);
    finishFraming();
  }

  function reset() {
    choose('arrow');
    setColor('primary');
    setImage(sample);
    setFailed(false);
    setCrop(undefined);
    setMarks([starter]);
    setSelected(starter.id);
  }

  function place(point: Point) {
    if (!loaded || framing || marks.length >= 200) return;
    const next = stamp(`sample-${++nextId.current}`, tool, point, view, color);
    setMarks([...marks, next]);
    setSelected(next.id);
  }

  const hint = tooSmall ? 'Draw a larger crop around the area you want to keep.'
    : tool === 'redact' ? 'Drag over a detail to hide it. Confirm to black it out.'
    : tool === 'crop' ? 'Drag the corners to frame the area you want to keep.'
    : marks.length >= 200 ? 'Remove a mark or reset to keep drawing.'
    : 'Tap or drag on the image. Select a mark to label it.';

  return <section id="edit" aria-labelledby="markup-title" className="markup">
    <div className="wrap markup-layout">
      <div className="markup-intro">
        <h2 id="markup-title">Show exactly <span>where to click.</span></h2>
        <p>Point to a button, highlight a field, or hide a private detail before you share.</p>
        <div className="markup-tip">
          <picture>
            <source media="(prefers-reduced-motion: reduce)" srcSet={tool === 'redact' ? restingStill : workingStill} />
            <img src={tool === 'redact' ? resting : working} width="86" height="86" alt="" loading="lazy" />
          </picture>
          <span role="status">{hint}</span>
        </div>
      </div>
      <div className="markup-editor" role="group" aria-label="Try screenshot editing" aria-describedby="markup-help">
        <span className="sr-only" id="markup-help">Press Enter on the screenshot to add a mark. Use arrow keys to move it, Shift for larger steps, and Alt to resize.</span>
        <div className="markup-tools" role="group" aria-label="Screenshot tools">
          {tools.map(([key, name, Glyph]) =>
            <IconButton key={key} label={name} aria-pressed={key === tool} variant={key === tool ? 'default' : 'neutral'}
              onClick={() => choose(key)} disabled={failed}><Glyph aria-hidden="true" /></IconButton>)}
          <IconButton label="Reset sample" variant="outline" className="markup-reset" onClick={reset}>
            <RotateCcw aria-hidden="true" />
          </IconButton>
        </div>
        {failed ? <p role="alert">The example couldn’t load. Reset the sample to try again.</p> :
          <div ref={picture} className="markup-picture" style={framing ? undefined : {
            maxWidth: Math.min(source.width * view.width, 800 * view.width / view.height),
          }}>
            {framing ? <CropStage src={image} altText="Summit hiking site with a Book a hike button." source={source}
              regionName={tool === 'redact' ? 'redaction' : 'crop'} opaqueRedaction={tool === 'redact'}
              annotations={marks} crop={region} disabled={!loaded} onLoaded={() => setLoaded(true)} onFailed={() => setFailed(true)}
              onChange={setRegion} onBegin={() => { previousRegion.current = region; }}
              onCancel={() => setRegion(previousRegion.current)} onCommit={() => {}} /> :
            <div onPointerDownCapture={event => {
              origin.current = event.button === 0 && !(event.target as Element).closest('button, svg') ?
                { x: event.clientX, y: event.clientY } : null;
            }} onPointerUpCapture={event => {
              // A single tap adds a ready-sized shape. Dragging uses the editor's
              // native source-relative geometry, including inside a crop.
              const point = origin.current;
              if (point && stage.current && marks.length === previousMarks.current.length &&
                Math.hypot(event.clientX - point.x, event.clientY - point.y) < 4) {
                place(sourcePoint(point, stage.current.getBoundingClientRect()));
              }
            }}>
              <AnnotationStage src={image} source={source} stageRef={stage} altText="Summit hiking site with a Book a hike button."
                tool={tool} onTool={next => { if (next !== 'blur') choose(next); }}
                annotations={marks} selected={selected} disabled={!loaded}
                onLoaded={() => setLoaded(true)} onFailed={() => setFailed(true)}
                onSelect={id => {
                  setSelected(id);
                  const mark = marks.find(item => item.id === id);
                  if (mark && mark.type !== 'blur') setColor(mark.color);
                }}
                onBegin={() => { previousMarks.current = marks; }}
                onCancel={() => { setMarks(previousMarks.current); setSelected(null); }}
                onCommit={() => {}}
                onChange={next => setMarks(next.map((mark, index) => index < previousMarks.current.length
                  ? mark : { ...mark, color }))}
                inline={{ drawing: true, crop, onKeyboardDraw: () => place({ x: view.x + view.width / 2, y: view.y + view.height / 2 }) }} />
              {current?.label && callout && <span className="markup-label" style={{
                left: `${Math.max(0, Math.min(1, callout.x)) * 100}%`,
                top: `${Math.max(0, Math.min(1, callout.y)) * 100}%`,
                transform: `translate(${callout.x < .32 ? '0' : callout.x > .68 ? '-100%' : '-50%'}, ${callout.y < .42 ? '10px' : 'calc(-100% - 10px)'})`,
              }}>{current.label}</span>}
            </div>}
          </div>}
        {!failed && <div className="markup-options">
          {framing ? <>
            <span>{tool === 'redact' ? 'Redact selection' : 'Crop screenshot'}</span>
            <IconButton label="Cancel" variant="outline" onClick={finishFraming}><X aria-hidden="true" /></IconButton>
            <IconButton label={tool === 'redact' ? 'Apply redaction' : 'Apply crop'} disabled={!loaded || !region || !!tooSmall} onClick={apply}><Check aria-hidden="true" /></IconButton>
          </> : <>
            <div className="markup-colors" role="group" aria-label="Annotation color">
              {colors.map(([value, name]) =>
                <IconButton key={name} label={name} variant="ghost" aria-pressed={color === value}
                  onClick={() => {
                    setColor(value);
                    setMarks(marks.map(mark => mark.id === selected ? { ...mark, color: value } : mark));
                  }}>
                  <span className="markup-swatch" style={{ background: value === 'primary' ? 'var(--main)' : value === 'highlight' ? 'var(--highlight)' : 'var(--foreground)' }} />
                </IconButton>)}
            </div>
            <div className="markup-edit">
              <Input aria-label="Callout label" disabled={!current} placeholder={current ? 'Add a label' : 'Select a mark'} maxLength={40} value={current?.label ?? ''}
                onChange={event => setMarks(marks.map(mark => mark.id === selected ? { ...mark, label: event.target.value } : mark))} />
              <IconButton label="Delete annotation" disabled={!current} variant="outline" onClick={() => {
                setMarks(marks.filter(mark => mark.id !== selected));
                setSelected(null);
                stage.current?.focus({ preventScroll: true });
              }}><Trash2 aria-hidden="true" /></IconButton>
            </div>
          </>}
        </div>}
      </div>
    </div>
  </section>;
}
