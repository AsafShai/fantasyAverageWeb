# Frontend

Read `src/ui/README.md` before writing or changing any UI. In short:

- New page: follow the closest existing page in `src/pages` or `src/mobile`. No new `.css` file and no raw `<table>`.
- Use the components in `src/ui` (`Button`, `Card`, `Heading`, `Toggle`, `Select`, `Table`, `Dialog`…), not raw elements.
- Use colour names from `src/ui/theme.css` (`bg-surface`, `text-muted`, `bg-accent`…), never `gray-500`, hex or `dark:` colours. Colours that mean data go in a `*.tones.ts` file.
- Desktop and phone (`src/mobile`, `--mr-*`) have separate looks. Do not mix them.
- A page made outside the app (for example a Claude artifact) starts from `src/ui/artifact-template.html`: keep its head, replace its body.

Check with `npm run lint`, `npm run build` and `npm test`.
