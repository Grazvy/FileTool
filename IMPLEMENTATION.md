# FileTool: implementation

This file covers how FileTool behaves, how it's built and how it's verified. The README covers the motivation.

## Behaviour

- **Input:** PDF, PNG and JPG. The format is read from the file's magic bytes; the name, extension and MIME type are ignored.
  - PDF: `%PDF-` within the first 1024 bytes.
  - PNG: `89 50 4E 47 0D 0A 1A 0A`.
  - JPG: `FF D8 FF`.
- **Sessions:**
  - Dropping files, or choosing **Open…**, starts a new session.
  - **+ Add file** adds more files of the same format.
- **PDF:**
  - A scrollable page preview. Each card has **−**, **↑** and **↓** buttons and a page number that updates as pages move.
  - Pages from several PDFs are merged, and each card shows which file it came from.
  - Removing a page hides it immediately. The last remaining page can't be removed.
  - Edits stay local until **Apply changes** (one document) or **Merge & apply changes** (several) is pressed. The button is only enabled when something has changed.
  - The result becomes the new working file.
- **Images:**
  - Convert PNG → JPG/PDF or JPG → PNG/PDF. The UI lists exactly the targets the backend reports.
  - Several images become one PDF, or are converted one by one to another image format.
  - **Crop** works on a single image only:
    - Drag to draw a frame, drag the frame to move it, use the 8 handles to resize, click to clear.
    - The Crop button is enabled only when the frame would actually cut something off.
    - The output keeps the source format and becomes the working file.
    - The crop box is sent as fractions (0–1), and at least 1 px is always kept.
- **Preview:**
  - **Expand** opens a larger view that shares the panel's state, so page edits and the crop frame stay in sync.
  - It closes with Esc, a backdrop click or **Close**.
  - Previews are never upscaled beyond the resolution they were rendered at.
- **Undo/redo:**
  - Buttons in the panel and in the modal, plus ⌘Z / ⇧⌘Z (Ctrl+Z / Shift+Ctrl+Z also work).
  - Each step is a snapshot of the documents, page order, crop frame and result, so undo also steps back over an apply, merge or crop.
  - A new upload clears the history.
- **Output:**
  - **Download** writes the result to `~/Downloads` and never overwrites: `name (1).pdf` and so on.
  - **Save as…** lets you pick the folder and filename. A batch asks only for a folder.
  - Filenames are derived from the upload and limited to printable ASCII.
  - Conversion results are offered for output only. Only apply/merge and crop replace the working file.

## Architecture

- **Main process** (`src/main/`): does all file work.
  - pdf-lib merges, reorders and removes pages, and embeds images into PDFs.
  - sharp decodes, converts and crops images, with EXIF orientation applied first.
- **Renderer** (`src/renderer/`): React UI.
  - Holds the session snapshots and the undo/redo history.
  - Renders PDF previews with pdf.js, lazily and cached per page.
- **Preload** (`src/preload/`): exposes a typed `window.api` to the renderer over IPC.

| Path | Role |
| --- | --- |
| `src/main/services/` | detection, PDF apply/merge, image convert/crop, capabilities, output |
| `src/main/ipc.ts` | IPC handlers and the open/save dialogs |
| `src/main/smoke.ts` | self-test for packaged builds (`--smoke`) |
| `src/preload/` | typed `window.api` bridge |
| `src/shared/` | types, crop math (fractions → pixels, ≥ 1 px), filename rules |
| `src/renderer/src/state/` | session snapshots and the undo/redo history (pure, unit-tested) |
| `src/renderer/src/components/` | UI: page cards, crop frame, modal, output bar |
| `build/icon.svg` | app icon source; `npm run icon` renders it to `build/icon.png`, which electron-builder turns into `icon.icns` |
| `scripts/copy-pdfjs-assets.mjs` | copies pdf.js fonts, CMaps and wasm locally, so previews work offline |

## Privacy measures

- The renderer runs sandboxed: context isolation on, Node integration off.
- It's served from a custom `app://` protocol with a strict Content-Security-Policy.
- Every outgoing http(s)/ws/ftp request is cancelled at the session level. In dev, only the local Vite server is allowed.
- New windows are denied and navigation away from the app is blocked, so nothing is handed to the system browser.
- Permission requests (camera, notifications and so on) are refused.

## Development

```sh
npm install         # also copies pdf.js assets into src/renderer/public/pdfjs
npm run dev         # run with hot reload
npm run typecheck
npm test            # unit tests (vitest)
npm run test:e2e    # builds, then drives the app with Playwright in hidden windows
npm run dist        # release/mac-arm64/FileTool.app (unsigned)
npm run dist:dmg    # .dmg installer
```

The app is unsigned, so macOS Gatekeeper warns the first time it's opened.

## Verification

- **Unit tests** (`tests/unit/`):
  - format detection, filename rules and crop math
  - PDF reorder/merge and every image conversion
  - EXIF-rotated images
  - output without overwriting
  - the session and history logic
- **End-to-end tests** (`tests/e2e/`): drive the built app.
  - Real clicks and mouse drags cover merging, page edits, modal sync, crop draw/move/resize, undo/redo, convert, batch, Download and Save as.
  - Native file dialogs are stubbed.
  - A test fails on any renderer console error, and one test confirms that outgoing requests are blocked.
- **Isolation:** tests never show a window and never write outside the repo.
  - `FILETOOL_HIDDEN=1` creates windows hidden and hides the Dock icon.
  - `FILETOOL_USERDATA` and `FILETOOL_DOWNLOADS` redirect the profile and Downloads folders. The e2e suite points them at `test-results/`.
- **Packaged build:** run its self-test.

```sh
FILETOOL_HIDDEN=1 FILETOOL_USERDATA="$PWD/test-results/smoke" \
  release/mac-arm64/FileTool.app/Contents/MacOS/FileTool --smoke   # prints "smoke: ok", exit 0
```
