# FileTool

A local replacement for online file converters.

## Motivation

Online converters require uploading your files, often sensitive ones like contracts or ID scans, to someone else's server. FileTool does the same jobs entirely on your Mac, so your files never leave it.

## Context

- **Platform:** a desktop app for macOS, built with Electron.
- **Files:** PDF, PNG and JPG.
- **PDFs:** reorder, remove and merge pages.
- **Images:** convert PNG and JPG to each other or to PDF, combine several images into one PDF, and crop.
- **Editing:** changes are previewed before they're applied, and every step can be undone.
- **Output:** results go to the Downloads folder or to a location you choose.

How it works, how to build it and how it's tested are described in [IMPLEMENTATION.md](IMPLEMENTATION.md).
