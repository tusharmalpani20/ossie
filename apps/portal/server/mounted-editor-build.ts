// These Bun harnesses serve the portal's built assets. Resolve Vite's ?url
// module to the same JS wrapper that supplies the actual worker URL in Ossie.
export function buildMountedEditor(entry: string) {
  return Bun.build({
    entrypoints: [entry],
    target: 'browser',
    define: { 'process.env.NODE_ENV': '"development"' },
    plugins: [{
      name: 'mounted-editor-pdf-worker',
      setup(build) {
        build.onResolve({ filter: /^pdfjs-dist\/build\/pdf\.worker\.min\.mjs\?url$/ }, () => {
          const [path] = new Bun.Glob('apps/portal/dist/assets/pdf.worker.min-*.js').scanSync({ absolute: true });
          if (!path) throw new Error('Build the portal before running mounted editor acceptance.');
          return { path };
        });
      },
    }],
  });
}
