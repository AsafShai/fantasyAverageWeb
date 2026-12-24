// Turns the backend's OpenAPI schema (src/types/generated/openapi.json) into
// src/types/generated/api.ts. Run both steps with `npm run api:types`.
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import openapiTS, { astToString } from 'openapi-typescript'

const HEADER = `// Generated from the backend's OpenAPI schema. Do not edit: change the backend
// model, then run \`npm run api:types\`. The app imports these types through
// src/types and src/minigames/types.ts.

`

/** @param {string} schemaJson the text of openapi.json */
export async function generateApiTypes(schemaJson) {
  return HEADER + astToString(await openapiTS(JSON.parse(schemaJson)))
}

if (process.argv[1]?.endsWith('api-types.mjs')) {
  const generated = fileURLToPath(new URL('../src/types/generated/', import.meta.url))
  await writeFile(`${generated}api.ts`, await generateApiTypes(await readFile(`${generated}openapi.json`, 'utf8')))
  console.log(`Wrote ${generated}api.ts`)
}
