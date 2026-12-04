# QR Code Generator

A modern, minimal web-based QR Code generator built with React, TypeScript, and Vite. The interface is in Traditional Chinese (zh-TW).

Enter any URL or text to instantly generate a QR Code, then download it as a PNG.

## Features

- Instant QR code generation as you type
- Multi-line text, Chinese and emoji supported (UTF-8)
- Download QR code as a 1024 × 1024 PNG, sharp enough to print
- "Share or save image" button on phones (Web Share API), so iPhone users can save straight to Photos
- In LINE, Facebook, Instagram and WeChat in-app browsers, where downloads often don't work, a hint explains how to long-press the image to save it (and offers to reopen the page in the default browser on LINE)
- Clear message when content is too long (max about 2,331 bytes; most Chinese characters take 3 bytes each) and a warning when the code gets too dense to scan reliably
- Clean, minimal UI with Tailwind CSS
- Fully client-side and self-contained: nothing you type is uploaded, and no third-party requests (the font is bundled)

## Tech Stack

- **React 19** + **TypeScript**
- **Vite** — dev server & bundler
- **Tailwind CSS v4**
- **qrcode** — QR code generation
- **lucide-react** — icons

## Getting Started

**Prerequisites:** Node.js

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the dev server:
   ```bash
   npm run dev
   ```

3. Open [http://localhost:3000/qr-code-generator/](http://localhost:3000/qr-code-generator/) in your browser.

   The dev server only listens on your own machine. To test from a phone on the same network, run `npm run dev -- --host` (anyone on that network can then reach the dev server, so only do this on a trusted network).

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start development server |
| `npm run build` | Build for production |
| `npm run preview` | Preview production build |
| `npm run lint` | Type check with TypeScript |

## Deployment

Every push is built and type-checked by GitHub Actions (`.github/workflows/deploy.yml`). Pushes to `master` are also deployed to GitHub Pages.
