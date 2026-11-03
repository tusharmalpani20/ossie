import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import { yCursorPluginKey } from "@tiptap/y-tiptap";
import { documentCarets } from "./document-body-carets";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import "./document-body-toolbar.css";
import { Input } from "@ossie/ui/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@ossie/ui/components/dialog";
import { documentBodyExtensions, safeBodyLink } from "./document-body-schema";
import { bodyCollaboration } from "./document-body-undo";

type BodyFormat = "bold" | "italic" | "bullets" | "numbers" | "link";
const bodyStyles = [{value:"paragraph",label:"Paragraph"},{value:"heading2",label:"Heading 2"},{value:"heading3",label:"Heading 3"}];
/** Original line icons follow the editor's current foreground/theme. */
function BodyFormatIcon({ format }: { format: BodyFormat }) {
  const paths = {
    bold: <><path d="M7 4h6a4 4 0 0 1 0 8H7V4Zm0 8h7a4 4 0 0 1 0 8H7v-8Z" /></>,
    italic: <><path d="M10 4h8M6 20h8M14 4 10 20" /></>,
    bullets: <><path d="M9 6h12M9 12h12M9 18h12" /><circle cx="3.5" cy="6" r="1.2" fill="currentColor" stroke="none" /><circle cx="3.5" cy="12" r="1.2" fill="currentColor" stroke="none" /><circle cx="3.5" cy="18" r="1.2" fill="currentColor" stroke="none" /></>,
    numbers: <><path d="M10 5h11M10 12h11M10 19h11M3 2h1v5M2.5 7h3M2.5 11c0-2 3-2 3-.5 0 1-3 2-3 3.5h3M2.5 17c3-1 4 2 1 2 3 0 2 3-1 2" /></>,
    link: <><path d="M9 8H7a4 4 0 0 0 0 8h2M15 8h2a4 4 0 0 1 0 8h-2M8 12h8" /></>,
  };
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[format]}</svg>;
}

export function DocumentBodyEditor({
  fragment,
  awareness,
  blockId,
  caretsEnabled,
  manager,
  disabled,
  focusInitially,
  accessibleLabel = "Document block body",
  helpText = "Paragraphs, headings, lists and links. Changes save automatically.",
  onBoundary,
  onFocus,
  onUndo,
  onRedo,
  onViewInteractionChange,
}: {
  fragment: Y.XmlFragment;
  awareness: Awareness | null;
  blockId: string;
  caretsEnabled: boolean;
  manager: Y.UndoManager;
  disabled: boolean;
  focusInitially: boolean;
  accessibleLabel?: string;
  helpText?: string;
  onBoundary: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onFocus: (focused: boolean) => void;
  onViewInteractionChange?: (active: boolean) => void;
}) {
  const [styleOpen, setStyleOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false),
    [href, setHref] = useState(""),
    [error, setError] = useState("");
  const [, update] = useState(0);
  const linkInput = useRef<HTMLInputElement>(null);
  const linkField = useRef<HTMLDivElement>(null);
  const [composing, setComposing] = useState(false);
  const compositionEnding = useRef(false);
  const caretGate = useRef(caretsEnabled && !disabled);
  caretGate.current = caretsEnabled && !disabled;
  const callbacks = useRef({ onBoundary, onFocus, onUndo, onRedo });
  callbacks.current = { onBoundary, onFocus, onUndo, onRedo };
  const editor = useEditor(
    {
      extensions: [
        ...documentBodyExtensions(),
        ...(awareness
          ? [documentCarets(awareness, blockId, () => caretGate.current)]
          : []),
        bodyCollaboration(
          fragment,
          manager,
          () => callbacks.current.onBoundary(),
          {
            undo: () => callbacks.current.onUndo(),
            redo: () => callbacks.current.onRedo(),
          },
        ),
      ],
      editable: !disabled,
      immediatelyRender: false,
      editorProps: {
        attributes: {
          role: "textbox",
          "aria-label": accessibleLabel,
          "aria-multiline": "true",
          class: "document-rich-body",
        },
      },
      onFocus: () => callbacks.current.onFocus(true),
      onBlur: () => {
        callbacks.current.onBoundary();
        callbacks.current.onFocus(false);
      },
      onTransaction: ({ editor: currentEditor, transaction }) => {
        update((value) => value + 1);
        // compositionend can precede the final DOM-to-Yjs transaction. A
        // viewport change may replace this view only after committed content.
        if (compositionEnding.current && transaction.docChanged && transaction.getMeta("composition") !== undefined && !currentEditor.view.composing) {
          compositionEnding.current = false; setComposing(false);
        }
      },
    },
    [fragment, manager, awareness, blockId, accessibleLabel],
  );
  const [linkFocusRequest, setLinkFocusRequest] = useState<{
    editor: typeof editor;
    fragment: Y.XmlFragment;
    blockId: string;
    href: string;
  } | null>(null);
  useLayoutEffect(() => {
    if (!linkFocusRequest) return;
    // Each rejected Apply creates a new request, even when the error is unchanged.
    // Consume after the error renders; retained validation cannot steal edit focus.
    setLinkFocusRequest(null);
    const input = linkInput.current;
    if (!linkOpen || disabled || !editor || editor.isDestroyed ||
      linkFocusRequest.editor !== editor || linkFocusRequest.fragment !== fragment ||
      linkFocusRequest.blockId !== blockId || linkFocusRequest.href !== href ||
      !error || !input?.isConnected || input.disabled) return;
    input.focus({ preventScroll: true });
    linkField.current?.scrollIntoView({ block: "center", inline: "nearest" });
  }, [linkFocusRequest, linkOpen, disabled, editor, fragment, blockId, href, error]);
  useEffect(() => {
    onViewInteractionChange?.(linkOpen || styleOpen || composing);
  }, [linkOpen, styleOpen, composing, onViewInteractionChange]);
  useEffect(() => () => {
    onViewInteractionChange?.(false);
  }, [onViewInteractionChange]);
  useEffect(() => {
    editor?.setEditable(!disabled);
  }, [editor, disabled]);
  useEffect(() => {
    if (editor && focusInitially) editor.commands.focus("start");
  }, [editor, focusInitially]);
  useEffect(() => {
    if (!editor) return;
    if (!caretsEnabled || disabled)
      awareness?.setLocalStateField("cursor", null);
    editor.view.dispatch(
      editor.state.tr.setMeta(yCursorPluginKey, { awarenessUpdated: true }),
    );
  }, [editor, awareness, caretsEnabled, disabled]);
  const act = (action: () => void) => {
    onBoundary();
    action();
    onBoundary();
  };
  return (
    <div className="document-body-editor"
      data-formatting-open={styleOpen || linkOpen ? "true" : undefined}
      onCompositionStartCapture={onViewInteractionChange ? event => {
        if (!editor?.view.dom.contains(event.target as Node)) return;
        compositionEnding.current = false;
        onViewInteractionChange(true);
        setComposing(true);
      } : undefined}
      onCompositionEndCapture={onViewInteractionChange ? event => {
        if (!editor?.view.dom.contains(event.target as Node)) return;
        // Capture precedes ProseMirror's end handler and final transaction.
        // A cancelled/no-change composition conservatively retains this
        // presentation until selection disposal. Peer updates cannot release it.
        compositionEnding.current = true;
      } : undefined}>
      <h3>Body</h3>
      <div
        className="document-body-toolbar document-body-toolbar-compact"
        onPointerDown={event => {
          // Pointer focus would hide the selected text before formatting. Keep
          // the editor selection; keyboard users still focus every control.
          if (event.button === 0 && (event.target as Element).closest("button:not([data-body-style])")) event.preventDefault();
        }}
        role="toolbar"
        aria-label="Body formatting"
      >
        <Select items={bodyStyles}
          value={editor?.isActive("heading", {level:2}) ? "heading2" : editor?.isActive("heading", {level:3}) ? "heading3" : "paragraph"}
          disabled={!editor || disabled} open={styleOpen}
          onOpenChange={open => { if (open) onViewInteractionChange?.(true); setStyleOpen(open); }}
          onValueChange={value => {
            if (!editor || disabled || !value) return;
            // ProseMirror retains and maps the selection while the Select owns
            // focus. Restoring numeric DOM offsets would lose peer edits.
            act(() => {
              const chain = editor.chain().focus();
              if (value === "paragraph") chain.setParagraph().run();
              else chain.setHeading({level:value === "heading2" ? 2 : 3}).run();
            });
          }}>
          <SelectTrigger data-body-style="" className="document-body-style" aria-label="Text style"><SelectValue /></SelectTrigger>
          {/* Return to prose: the contextual trigger may hide during popup dismissal. */}
          <SelectContent finalFocus={() => editor?.view.dom ?? false}>{bodyStyles.map(style => <SelectItem key={style.value} value={style.value}>{style.label}</SelectItem>)}</SelectContent>
        </Select>
        <IconButton label="Bold"
          variant="neutral"
          disabled={!editor || disabled}
          aria-pressed={editor?.isActive("bold") ?? false}
          onClick={() =>
            act(() => {
              editor?.chain().focus().toggleBold().run();
            })
          }
        >
          <BodyFormatIcon format="bold" />
        </IconButton>
        <IconButton label="Italic"
          variant="neutral"
          disabled={!editor || disabled}
          aria-pressed={editor?.isActive("italic") ?? false}
          onClick={() =>
            act(() => {
              editor?.chain().focus().toggleItalic().run();
            })
          }
        >
          <BodyFormatIcon format="italic" />
        </IconButton>
        <IconButton label="Bullet list"
          variant="neutral"
          disabled={!editor || disabled}
          aria-pressed={editor?.isActive("bulletList") ?? false}
          onClick={() =>
            act(() => {
              editor?.chain().focus().toggleBulletList().run();
            })
          }
        >
          <BodyFormatIcon format="bullets" />
        </IconButton>
        <IconButton label="Numbered list"
          variant="neutral"
          disabled={!editor || disabled}
          aria-pressed={editor?.isActive("orderedList") ?? false}
          onClick={() =>
            act(() => {
              editor?.chain().focus().toggleOrderedList().run();
            })
          }
        >
          <BodyFormatIcon format="numbers" />
        </IconButton>
        <IconButton label="Link"
          variant="neutral"
          disabled={!editor || disabled}
          aria-pressed={editor?.isActive("link") ?? false}
          onClick={() => {
            onViewInteractionChange?.(true);
            setHref(editor?.getAttributes("link").href ?? "");
            setError("");
            setLinkOpen(true);
          }}
        >
          <BodyFormatIcon format="link" />
        </IconButton>
      </div>
      <EditorContent editor={editor} />
      <small>{helpText}</small>
      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        <DialogContent>
          <DialogTitle>Add a link</DialogTitle>
          <DialogDescription>
            Link the selected text to a complete http or https address.
          </DialogDescription>
          <div ref={linkField} className="grid gap-4">
            <label htmlFor="document-body-link">Link address</label>
            <Input
              ref={linkInput}
              id="document-body-link"
              disabled={disabled}
              value={href}
              aria-invalid={!!error}
              aria-describedby={error ? "document-body-link-error" : undefined}
              onChange={(event) => setHref(event.target.value)}
            />
            {error && (
              <p
                id="document-body-link-error"
                role="alert"
                className="field-error"
              >
                {error}
              </p>
            )}
          </div>
          <Button
            disabled={disabled}
            onClick={() => {
              if (!safeBodyLink(href)) {
                setError("Enter a complete http or https address.");
                setLinkFocusRequest({ editor, fragment, blockId, href });
                return;
              }
              act(() => {
                editor
                  ?.chain()
                  .focus()
                  .extendMarkRange("link")
                  .setLink({ href })
                  .run();
              });
              setLinkOpen(false);
            }}
          >
            Apply link
          </Button>
          <Button
            variant="neutral"
            disabled={disabled}
            onClick={() => {
              act(() => {
                editor?.chain().focus().unsetLink().run();
              });
              setLinkOpen(false);
            }}
          >
            Remove link
          </Button>
          <Button variant="neutral" onClick={() => setLinkOpen(false)}>
            Cancel
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
