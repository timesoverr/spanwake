# Contribute to Spanwake

For an import problem, start with a tiny synthetic trace containing only the fields needed to reproduce it. Describe the exporter, expected timing and browser. Never attach production traces, credentials, customer identifiers or prompts. Check that any timing snapshot is safe to disclose.

Run `npm test` and `npm run build`. For UI changes also run the browser suite in the [README](README.md). Set BROWSER_CHANNEL to msedge to use an installed Edge. Keep both languages usable offline. When changing scheduling semantics, add a small hand-calculated fork/join example with expected wall time and clarify any new assumptions.

Core files are engine.mjs, recorder.mjs and cli.mjs. The builder inlines web/ with three explicit fixtures. Never add user captures to the build list. Use a scratch directory outside the tracked tree for local inputs.
