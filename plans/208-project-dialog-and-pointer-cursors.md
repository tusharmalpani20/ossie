# Project dialog and pointer cursors

Remove both nonessential Create Project paragraphs as requested: the workflow
description and the Project Owner/empty Project note. Keep the title, field
instructions, validation, recovery notices and actions.

Provide pointer cursors for enabled semantic click targets in shared UI styles,
covering native buttons, links, selects, check/radio inputs and common ARIA
controls across Portal and extension. Exclude disabled controls; preserve
specialized drag/resize cursor styles.

Verification: `bun run check`, `git diff --check`, and desktop/narrow browser
inspection of Create Project. Inspect computed cursors for enabled buttons,
links, and text inputs. No test was added for a reversible copy/style change.
