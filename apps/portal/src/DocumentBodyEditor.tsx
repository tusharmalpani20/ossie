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
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@ossie/ui/components/dialog";
import { documentBodyExtensions, safeBodyLink } from "./document-body-schema";
import { bodyCollaboration } from "./document-body-undo";

type BodyFormat = "paragraph" | "heading2" | "heading3" | "bold" | "italic" | "bullets" | "numbers" | "link";
/** Original line icons follow the editor's current foreground/theme. */
function BodyFormatIcon({ format }: { format: BodyFormat }) {
  const paths = {
    paragraph: <><path d="M13 20V4h5M17 20V4M13 4H9a4 4 0 0 0 0 8h4" /></>,
    heading2: <><path d="M3 5v14M12 5v14M3 12h9M16 10c0-3 5-3 5 0 0 2-5 4-5 7h5" /></>,
    heading3: <><path d="M3 5v14M12 5v14M3 12h9M16 8c6-2 6 5 2 4 5-1 5 6-2 5" /></>,
    bold: <><path d="M7 4h6a4 4 0 0 1 0 8H7V4Zm0 8h7a4 4 0 0 1 0 8H7v-8Z" /></>,
    italic: <><path d="M10 4h8M6 20h8M14 4 10 20" /></>,
    bullets: <><path d="M9 6h12M9 12h12M9 18h12" /><circle cx="4" cy="6" r="1" /><circle cx="4" cy="12" r="1" /><circle cx="4" cy="18" r="1" /></>,
    numbers: <><path d="M10 6h11M10 12h11M10 18h11M3 3h1v5M2 8h4M2 14c0-3 4-3 4-1 0 1-4 3-4 5h4" /></>,
    link: <><path d="m10 13 4-4M8 15l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M16 9l1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" transform="translate(1 -1) scale(.9)" /></>,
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
    onViewInteractionChange?.(linkOpen || composing);
  }, [linkOpen, composing, onViewInteractionChange]);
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
          if (event.button === 0 && (event.target as Element).closest("button")) event.preventDefault();
        }}
        role="toolbar"
        aria-label="Body formatting"
      >
        <IconButton label="Paragraph"
          variant="neutral"
          disabled={!editor || disabled}
          aria-pressed={editor?.isActive("paragraph") ?? false}
          onClick={() =>
            act(() => {
              editor?.chain().focus().setParagraph().run();
            })
          }
        >
          <BodyFormatIcon format="paragraph" />
        </IconButton>
        {([2, 3] as const).map((level) => (
          <IconButton
            label={`Heading ${level}`}
            key={level}
            variant="neutral"
            disabled={!editor || disabled}
            aria-pressed={editor?.isActive("heading", { level }) ?? false}
            onClick={() =>
              act(() => {
                editor?.chain().focus().toggleHeading({ level }).run();
              })
            }
          >
            <BodyFormatIcon format={level === 2 ? "heading2" : "heading3"} />
          </IconButton>
        ))}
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
