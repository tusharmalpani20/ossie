# Ossie Capture

Ossie Capture records browser workflows and saves them as steps in a Document or screens in a Demo. The extension connects to one Ossie instance at a time and uploads screenshots to the selected Project's Media Library.

## Install in Chromium

On a built Ossie instance, sign in and open **My profile**. Use the download icon in **Ossie Capture** to get the ZIP. Extract it into a folder, then go to `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**, and select that folder. To update, extract the new ZIP over the unpacked build and choose **Reload** in Chromium.

To make the download available during local development, run `bun run package:extension` from the repository root. The full `bun run build` also creates the archive.

### Install from a source checkout

Start Ossie using the [local setup guide](../../README.md#run-ossie-locally). From the repository root, build the extension:

```sh
bun --cwd=apps/extension run build
```

In Chromium's extension settings, turn on **Developer mode**, choose **Load unpacked**, and select `apps/extension/dist`. Open Ossie Capture from the browser toolbar. Rebuild and reload the extension after changing its code.

## Connect to Ossie

1. Choose **Continue with app.ossie.io** or **Use a custom server**. For a custom server, enter the HTTPS address or `http://localhost:5173` for local development. Choose **Verify instance**.
2. Allow browser access if prompted. If Chrome closes the popup, reopen Ossie Capture to continue.
3. Choose **Sign in** and approve access in Ossie. If the extension needs a code, choose **Use a sign-in code instead** and enter the code shown after approval.
4. Choose your Organization and Project. Open your initials to manage the connection or sign out.

## Record and review a workflow

Use the arrow next to Start to switch between Document and Demo. Ossie remembers your choice. Choose a new draft or select an existing draft and check where your recording will go. **Position from editor** uses the insertion point you picked in Ossie.

Start capture on the tab you want to record. Drag the six dots to move the controls out of the way. Pause to skip part of a workflow and resume from the extension. Choose **Finish** to review your work.

In review, edit instructions, reorder actions, exclude duplicates or retake a screenshot. Open **Capture details** to edit image descriptions. You can also mark up Document screenshots. Check the destination and confirm to save a private draft. Reopen it from **Recent work** in the popup or search recent items in the side panel.

Screenshots upload during recording and can include anything visible on the page. Pause before showing private information. You can redact a screenshot in the Ossie editor after saving. Redaction creates a separate copy. Both redacting an image and excluding an action leave the original upload in the Project's Media Library.

If you close the popup while reviewing, reopen it in the same browser session. Ossie restores instructions, descriptions, ordering, exclusions and applied marks after checking your account and capture. If another window is editing the capture, finish there first. Apply marks before closing the editor and save the draft before quitting Chrome. Confirming **Leave review** discards temporary edits.

Return to the original tab to resume a paused capture. If the browser worker restarted, review and finish the recovered steps or discard the capture before starting another. If an upload or Finish needs confirmation, use **Check capture status** or **Check Finish status** before retrying.

## Develop and test

`bun run dev:extension` serves a visual preview at [localhost:5174](http://localhost:5174). Use the installed extension to check browser permissions, sign-in, capture, and recovery.

```sh
bun run test:fast apps/extension
```

See the [extension contract](../../docs/extension-spec.md) for behavior and boundaries, the [manual capture checks](../../docs/manual-e2e-checklist.md#test-sequence-and-expected-results) for browser steps, and the [testing guide](../../docs/testing.md) for test setup.
