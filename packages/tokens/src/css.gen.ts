import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { toCss } from './css';

writeFileSync(fileURLToPath(new URL('./tokens.css', import.meta.url)), toCss());
