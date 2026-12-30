#!/usr/bin/env node
// Witness CLI entrypoint.
import { main } from '../src/cli.mjs';

const code = await main(process.argv.slice(2));
process.exitCode = code ?? 0;
