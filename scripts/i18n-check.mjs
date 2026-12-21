#!/usr/bin/env node
import process from 'node:process';
import { runCheck } from './i18nCli.ts';

const strict = process.argv.includes('--strict');
const all = process.argv.includes('--all');

const { exitCode, report } = await runCheck(undefined, { strict, all });
console.log(report);
process.exit(exitCode);
