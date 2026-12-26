// Every test file gets its own empty workspace, so tests never touch your real projects/ and assets/.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll } from 'vitest';

const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'bananavinci-test-'));
process.env.BANANA_WORKSPACE = workspace;

afterAll(() => fs.rmSync(workspace, { recursive: true, force: true, maxRetries: 5 }));
