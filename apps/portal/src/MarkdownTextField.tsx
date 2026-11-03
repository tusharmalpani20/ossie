import { useLayoutEffect, useRef, useState, type ComponentProps } from 'react';
import { Textarea } from '@ossie/ui/components/textarea';
import { IconButton } from '@ossie/ui/components/icon-button';
import { MarkdownBody } from './MarkdownBody';
import { MarkdownFormatIcon, markdownTools } from './markdown-body-tools';
import { formatMarkdown } from './document-markdown-format';

/** Plain Y.Text-backed fields share the same source/reading interaction as body fragments. */
export function MarkdownTextField({value,onValueChange,...props}: Omit<ComponentProps<typeof Textarea>,'value'|'onChange'> & {
  value:string; onValueChange:(value:string)=>void;
}) {
  const [editing,setEditing] = useState(false), field = useRef<HTMLTextAreaElement>(null), root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (editing) field.current?.focus(); },[editing]);
  return <div ref={root} className="document-body-editor document-markdown-editor" data-mode={editing ? 'source' : 'preview'}
    onBlurCapture={event => { if (!root.current?.contains(event.relatedTarget as Node)) setEditing(false); }}>
    {editing && <><p className="markdown-mode-hint">Markdown · click outside to preview</p>
      <div className="document-body-toolbar document-body-toolbar-compact" role="toolbar" aria-label="Body formatting"
        onPointerDown={event => { if(event.button===0)event.preventDefault(); }}>
        {markdownTools.map(([format,label]) => <IconButton key={format} label={label} variant="neutral" disabled={props.disabled}
          onClick={() => {
            const input=field.current;if(!input)return;
            const change=formatMarkdown(value,input.selectionStart,input.selectionEnd,format);
            onValueChange(value.slice(0,change.from)+change.text+value.slice(change.to));
            requestAnimationFrame(() => {if (input.isConnected && !input.disabled) {input.focus();input.setSelectionRange(change.selectFrom,change.selectTo);}});
          }}><MarkdownFormatIcon format={format}/></IconButton>)}
      </div></>}
    <div className="document-body-source"><Textarea {...props} className={`${props.className ?? ""} markdown-textarea-source`} ref={field} value={value}
      onChange={event => onValueChange(event.target.value)} onFocus={event => {setEditing(true);props.onFocus?.(event);}} /></div>
    {!editing && <div className="markdown-body-preview" role="group" tabIndex={props.disabled ? -1 : 0}
      aria-label="Edit Guide body" aria-disabled={props.disabled || undefined}
      onClick={event => {if(!props.disabled && !(event.target as HTMLElement).closest('a'))setEditing(true);}}
      onKeyDown={event => {if(event.target===event.currentTarget && !props.disabled && ['Enter',' '].includes(event.key)){event.preventDefault();setEditing(true);}}}>
      {value.trim()?<MarkdownBody source={value}/>:<span className="markdown-body-placeholder">Write something…</span>}
    </div>}
  </div>;
}
