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

1. Enter your instance's address and choose **Verify instance**. Use its HTTPS address, or `http://localhost:5173` for the local setup. Allow browser access to the instance if prompted.
2. Choose **Sign in** and approve access in Ossie. The extension completes sign-in automatically when the browser supports it. If needed, use **Use a sign-in code instead** and enter the code shown after approval.
3. Choose your Organization and Project. To connect to a different Ossie instance, sign out of the extension first.

## Record and review a workflow

Choose Document or Demo and select a new draft or an existing one. For an existing draft, review where the new Steps or Screens will go. If you started capture from an editor, **Position from editor** uses the position you selected there.

Start capture in the tab you want to record. Pause when you need to stop recording. In **Review**, reorder the captured actions, edit their instructions and image descriptions, and remove any actions you want to exclude. Choose **Finish new Draft** for a new draft. For an existing draft, check the destination again, then choose the button to add the selected Steps or Screens. Confirm to save, then open the draft in Ossie to continue editing.

Screenshots upload during recording and can contain anything visible on the page. Removing an action from the review leaves its uploaded image in the Project's Media Library. **Use redacted copy** selects a separate image with pixels removed from the chosen region. The original upload is retained separately.

Return to the original tab to resume a paused capture. If the browser worker restarted, review and finish the recovered steps or discard the capture before starting another. If an upload or Finish needs confirmation, use **Check capture status** or **Check Finish status** before retrying.

## Develop and test

`bun run dev:extension` serves a visual preview at [localhost:5174](http://localhost:5174). Use the installed extension to check browser permissions, sign-in, capture, and recovery.

```sh
bun run test:fast apps/extension
```

See the [extension contract](../../docs/extension-spec.md) for behavior and boundaries, the [manual capture checks](../../docs/manual-e2e-checklist.md#test-sequence-and-expected-results) for browser steps, and the [testing guide](../../docs/testing.md) for test setup.
