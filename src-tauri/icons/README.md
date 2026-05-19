# Janet Icons

Place your application icons in this directory:

- `32x32.png` - Small icon
- `128x128.png` - Standard icon
- `128x128@2x.png` - High DPI icon (256x256)
- `icon.icns` - macOS icon bundle
- `icon.ico` - Windows icon bundle

You can generate these icons from a single PNG image using the Tauri CLI:

```bash
npm run tauri icon /path/to/your/icon.png
```

Or use a tool like:
- [Icon Kitchen](https://icon.kitchen/)
- [Favicon.io](https://favicon.io/)

For now, the app will use default Tauri icons if these are not present.
