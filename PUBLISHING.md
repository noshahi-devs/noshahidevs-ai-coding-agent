# VSIX Packaging and Marketplace Publishing

## Before packaging

1. Create an exact 128x128 PNG at `media/icon.png` with the NoshahiDevs charcoal, amber, red, and cream palette.
2. Set the final package icon in `package.json`:

   ```json
   "icon": "media/icon.png"
   ```

3. Add Marketplace screenshots or GIFs to `README.md`.
4. Verify the extension by running `npm install`, `npm run test`, and `npm run build`.
5. Press `F5` in VS Code and test provider setup, file reads, diffs, diagnostics, terminal approval, and undo.

## Package locally

```bash
npm install
npm run build
npx vsce package
```

Install the generated `noshahidevs-coding-agent-0.0.1.vsix` with Extensions: Install from VSIX.

## Create and publish

1. Create a Microsoft/Azure DevOps Personal Access Token with Marketplace: Manage scope.
2. Create a Marketplace publisher whose ID is exactly `NoshahiDevs`.
3. Run:

   ```bash
   npx vsce login NoshahiDevs
   npx vsce publish
   ```

The user-facing marketplace URL will be:

`https://marketplace.visualstudio.com/items?itemName=NoshahiDevs.noshahidevs-coding-agent`

For a later patch release:

```bash
npx vsce publish patch
```
