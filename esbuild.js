const esbuild = require("esbuild");

const watch = process.argv.includes("--watch");

const contextOptions = {
  entryPoints: ["src/extension.ts"],
  bundle: true,
  outfile: "dist/extension.js",
  external: ["vscode"],
  format: "cjs",
  platform: "node",
  target: "node18",
  loader: { ".png": "dataurl" },
  sourcemap: true
};

async function build() {
  if (watch) {
    const context = await esbuild.context(contextOptions);
    await context.watch();
    console.log("Watching for extension changes...");
    return;
  }

  await esbuild.build(contextOptions);
  console.log("Extension bundle built.");
}

build().catch((error) => {
  console.error(error);
  process.exit(1);
});
