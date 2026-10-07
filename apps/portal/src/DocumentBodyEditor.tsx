import { useEffect, useRef, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import { yCursorPluginKey } from "@tiptap/y-tiptap";
import { documentCarets } from "./document-body-carets";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@ossie/ui/components/dialog";
import { documentBodyExtensions, safeBodyLink } from "./document-body-schema";
import { bodyCollaboration } from "./document-body-undo";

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
}) {
  const [linkOpen, setLinkOpen] = useState(false),
    [href, setHref] = useState(""),
    [error, setError] = useState("");
  const [, update] = useState(0);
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
      onTransaction: () => update((value) => value + 1),
    },
    [fragment, manager, awareness, blockId, accessibleLabel],
  );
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
    <div className="document-body-editor">
      <h3>Body</h3>
      <div
        className="document-body-toolbar"
        role="toolbar"
        aria-label="Body formatting"
      >
        <Button
          variant="neutral"
          disabled={!editor || disabled}
          aria-pressed={editor?.isActive("paragraph") ?? false}
          onClick={() =>
            act(() => {
              editor?.chain().focus().setParagraph().run();
            })
          }
        >
          Paragraph
        </Button>
        {([2, 3] as const).map((level) => (
          <Button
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
            Heading {level}
          </Button>
        ))}
        <Button
          variant="neutral"
          disabled={!editor || disabled}
          aria-pressed={editor?.isActive("bold") ?? false}
          onClick={() =>
            act(() => {
              editor?.chain().focus().toggleBold().run();
            })
          }
        >
          Bold
        </Button>
        <Button
          variant="neutral"
          disabled={!editor || disabled}
          aria-pressed={editor?.isActive("italic") ?? false}
          onClick={() =>
            act(() => {
              editor?.chain().focus().toggleItalic().run();
            })
          }
        >
          Italic
        </Button>
        <Button
          variant="neutral"
          disabled={!editor || disabled}
          aria-pressed={editor?.isActive("bulletList") ?? false}
          onClick={() =>
            act(() => {
              editor?.chain().focus().toggleBulletList().run();
            })
          }
        >
          Bullet list
        </Button>
        <Button
          variant="neutral"
          disabled={!editor || disabled}
          aria-pressed={editor?.isActive("orderedList") ?? false}
          onClick={() =>
            act(() => {
              editor?.chain().focus().toggleOrderedList().run();
            })
          }
        >
          Numbered list
        </Button>
        <Button
          variant="neutral"
          disabled={!editor || disabled}
          aria-pressed={editor?.isActive("link") ?? false}
          onClick={() => {
            setHref(editor?.getAttributes("link").href ?? "");
            setError("");
            setLinkOpen(true);
          }}
        >
          Link
        </Button>
      </div>
      <EditorContent editor={editor} />
      <small>{helpText}</small>
      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        <DialogContent>
          <DialogTitle>Add a link</DialogTitle>
          <DialogDescription>
            Link the selected text to a complete http or https address.
          </DialogDescription>
          <label htmlFor="document-body-link">Link address</label>
          <Input
            id="document-body-link"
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
          <Button
            disabled={disabled}
            onClick={() => {
              if (!safeBodyLink(href)) {
                setError("Enter a complete http or https address.");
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
