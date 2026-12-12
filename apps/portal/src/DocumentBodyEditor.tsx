import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useEditor, EditorContent, type Editor } from '@tiptap/react';
import type * as Y from 'yjs';
import type { Awareness } from 'y-protocols/awareness';
import { yCursorPluginKey } from '@tiptap/y-tiptap';
import { DRAFT_BODY_MAX_CHARACTERS, draftBodyToMarkdown, materializeDraftBody } from '@ossie/shared';
import { clipboardImage, clipboardMarkdown, type PasteImage } from './document-clipboard';
import { documentCarets } from './document-body-carets';
import { IconButton } from '@ossie/ui/components/icon-button';
import { MarkdownFormatIcon, markdownTools } from './markdown-body-tools';
import { documentBodyExtensions } from './document-body-schema';
import { bodyCollaboration } from './document-body-undo';
import { MarkdownBody } from './MarkdownBody';
import { formatMarkdown, type MarkdownFormat } from './document-markdown-format';
import './document-body-toolbar.css';

function isSource(editor: Editor) { return editor.state.doc.childCount === 1 && editor.state.doc.firstChild?.type.name === 'markdown'; }

export function DocumentBodyEditor({ fragment, awareness, blockId, caretsEnabled, manager, disabled,
  focusInitially, accessibleLabel = 'Document block body', helpText: _helpText,
  onBoundary, onFocus, onUndo, onRedo, onViewInteractionChange, onPasteImage,
}: {
  fragment: Y.XmlFragment; awareness: Awareness | null; blockId: string; caretsEnabled: boolean;
  manager: Y.UndoManager; disabled: boolean; focusInitially: boolean; accessibleLabel?: string; helpText?: string;
  onBoundary: () => void; onFocus: (focused: boolean) => void; onUndo: () => void; onRedo: () => void;
  onViewInteractionChange?: (active: boolean) => void;
  onPasteImage?: PasteImage;
}) {
  const [editing, setEditing] = useState(false), [, update] = useState(0);
  const [pasteError, setPasteError] = useState('');
  const root = useRef<HTMLDivElement>(null), composing = useRef(false);
  const caretGate = useRef(caretsEnabled && !disabled); caretGate.current = caretsEnabled && !disabled;
  const callbacks = useRef({onBoundary,onFocus,onUndo,onRedo,onViewInteractionChange,onPasteImage});
  callbacks.current = {onBoundary,onFocus,onUndo,onRedo,onViewInteractionChange,onPasteImage};
  const pasteFile = (data: DataTransfer) => {
    if (callbacks.current.onPasteImage) callbacks.current.onPasteImage(clipboardImage(data));
    else setPasteError('Paste text or Markdown here. Screenshots belong on a Document Step.');
  };
  const ensureSource = (current: Editor) => {
    if (!current.isEditable || isSource(current)) return;
    const text = draftBodyToMarkdown(materializeDraftBody(fragment));
    callbacks.current.onBoundary();
    current.commands.setContent({type:'doc',content:[{type:'markdown',...(text ? {content:[{type:'text',text}]} : {})}]});
    callbacks.current.onBoundary();
  };
  const apply = (current: Editor, format: MarkdownFormat) => {
    if (!current.isEditable) return;
    ensureSource(current);
    const selection = current.state.selection;
    const change = formatMarkdown(current.state.doc.textContent, selection.from - 1, selection.to - 1, format);
    callbacks.current.onBoundary();
    const chain = current.chain().focus();
    if (change.text) chain.insertContentAt({from:change.from + 1,to:change.to + 1}, {type:'text',text:change.text});
    else chain.deleteRange({from:change.from + 1,to:change.to + 1});
    chain.setTextSelection({from:change.selectFrom + 1,to:change.selectTo + 1}).run();
    callbacks.current.onBoundary();
  };
  const editor = useEditor({
    extensions: [...documentBodyExtensions(), ...(awareness ? [documentCarets(awareness,blockId,() => caretGate.current)] : []),
      bodyCollaboration(fragment,manager,() => callbacks.current.onBoundary(),{
        undo:() => callbacks.current.onUndo(),redo:() => callbacks.current.onRedo(),
      })],
    editable:!disabled, immediatelyRender:false, enableInputRules:false, enablePasteRules:false,
    editorProps: {
      attributes:{role:'textbox','aria-label':accessibleLabel,'aria-multiline':'true',class:'document-rich-body document-markdown-source',spellcheck:'true'},
      handleKeyDown: (view,event) => {
        if (disabled || event.isComposing) return false;
        if (event.key === 'Enter') { event.preventDefault(); view.dispatch(view.state.tr.insertText('\n')); return true; }
        if ((event.ctrlKey || event.metaKey) && ['b','i'].includes(event.key.toLowerCase())) {
          event.preventDefault(); if (editor) apply(editor,event.key.toLowerCase() === 'b' ? 'bold' : 'italic'); return true;
        }
        // Old rich-text shortcuts must not add marks to literal Markdown source.
        if ((event.ctrlKey || event.metaKey) && event.altKey && ['0','1','2','3'].includes(event.key)) {
          event.preventDefault(); if (editor) apply(editor,event.key === '0' ? 'paragraph' : `heading${event.key}` as MarkdownFormat); return true;
        }
        if ((event.ctrlKey || event.metaKey) && event.shiftKey && ['7','8','&','*'].includes(event.key)) {
          event.preventDefault(); if (editor) apply(editor,['7','&'].includes(event.key) ? 'numbers' : 'bullets'); return true;
        }
        return false;
      },
      handleDOMEvents: {
        paste: (view, event) => {
          const data = event.clipboardData;
          if (!view.editable || !data) return false;
          event.preventDefault();
          setPasteError('');
          const text = clipboardMarkdown(data);
          // ProseMirror's insertText('') deletes a selection, even for an image-only paste.
          if (!text.trim()) {
            if (data.files.length) pasteFile(data);
            else setPasteError('No text to paste. Copy text or Markdown and try again.');
            return true;
          }
          const {doc, selection} = view.state;
          const remaining = doc.textContent.length - doc.textBetween(selection.from, selection.to).length;
          if (remaining + text.length > DRAFT_BODY_MAX_CHARACTERS || /[\0\uD800-\uDFFF]/u.test(text)) {
            setPasteError('Paste plain text or Markdown within the 100,000 character limit.');
            return true;
          }
          callbacks.current.onBoundary();
          view.dispatch(view.state.tr.insertText(text).scrollIntoView());
          callbacks.current.onBoundary();
          return true;
        },
        drop: (view, event) => {
          if (!event.dataTransfer?.files.length) return false;
          event.preventDefault();
          if (view.editable) pasteFile(event.dataTransfer);
          return true;
        },
      },
    },
    onFocus: ({editor:current}) => { ensureSource(current); setEditing(true); callbacks.current.onFocus(true); },
    onBlur: ({event}) => {
      callbacks.current.onBoundary();
      if (root.current?.contains(event.relatedTarget as Node)) return;
      if (!composing.current) setEditing(false);
      callbacks.current.onFocus(false);
    },
    onTransaction: ({transaction}) => {
      if (transaction.docChanged) setPasteError('');
      update(value => value + 1);
    },
  },[fragment,manager,awareness,blockId,accessibleLabel]);
  // Focus after the source becomes visible, before a containing Dialog restores
  // focus elsewhere when its previously focused reading view disappears.
  useLayoutEffect(() => {
    if (editing && editor && !disabled && !editor.view.hasFocus()) {
      ensureSource(editor);
      editor.view.focus();
    }
  },[editing,editor,disabled]);
  useEffect(() => { editor?.setEditable(!disabled); },[editor,disabled]);
  useEffect(() => { if (editor && focusInitially && !disabled) { setEditing(true); editor.commands.focus('start'); } },[editor,focusInitially,disabled]);
  useEffect(() => {
    if (!editor) return;
    if (!caretsEnabled || disabled) awareness?.setLocalStateField('cursor',null);
    editor.view.dispatch(editor.state.tr.setMeta(yCursorPluginKey,{awarenessUpdated:true}));
  },[editor,awareness,caretsEnabled,disabled]);
  useEffect(() => () => callbacks.current.onViewInteractionChange?.(false),[]);
  const source = editor ? isSource(editor) ? editor.state.doc.textContent : draftBodyToMarkdown(materializeDraftBody(fragment)) : '';
  const open = () => { if (disabled || !editor) return; setEditing(true); };
  return <div ref={root} className="document-body-editor document-markdown-editor" data-mode={editing ? 'source' : 'preview'}
    onBlurCapture={event => { if (!root.current?.contains(event.relatedTarget as Node) && !composing.current) setEditing(false); }}
    onCompositionStartCapture={() => { composing.current=true; callbacks.current.onViewInteractionChange?.(true); }}
    onCompositionEndCapture={() => { composing.current=false; callbacks.current.onViewInteractionChange?.(false); }}>
    {editing && <>
      <p className="markdown-mode-hint">Markdown · click outside to preview</p>
      <div className="document-body-toolbar document-body-toolbar-compact" role="toolbar" aria-label="Body formatting"
        onPointerDown={event => { if (event.button === 0) event.preventDefault(); }}>
        {markdownTools.map(([format,label]) => <IconButton key={format} label={label} variant="neutral" disabled={!editor || disabled}
          onClick={() => { if (editor) apply(editor,format); }}><MarkdownFormatIcon format={format} /></IconButton>)}
      </div>
    </>}
    <div className="document-body-source"><EditorContent editor={editor} /></div>
    {pasteError && <p className="field-error" role="alert">{pasteError}</p>}
    {!editing && <div className="markdown-body-preview" role="group" tabIndex={disabled ? -1 : 0} aria-label={`Edit ${accessibleLabel}`}
      aria-disabled={disabled || undefined} onClick={event => { if (!(event.target as HTMLElement).closest('a')) open(); }}
      onKeyDown={event => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {event.preventDefault();open();} }}>
      {source.trim() ? <MarkdownBody source={source} /> : <span className="markdown-body-placeholder">Write something…</span>}
    </div>}
  </div>;
}
