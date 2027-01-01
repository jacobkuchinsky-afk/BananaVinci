#!/usr/bin/env node
// Starts BananaVinci's MCP server on stdin and stdout. An AI program runs it with the full path of this file:
//
//   claude mcp add bananavinci --scope user -- node /full/path/to/mcp/server.mjs
//
// It works from any folder. README.md says more.
import { Console } from 'node:console';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { repairEnvironment } from './environment.mjs';

// stdout carries the messages, and nothing else. Some of the editor's code logs to the console.
globalThis.console = new Console(process.stderr, process.stderr);
repairEnvironment();
process.chdir(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));

const { register } = await import('tsx/esm/api');
register();
const { serve } = await import('./serve.ts');
serve();
