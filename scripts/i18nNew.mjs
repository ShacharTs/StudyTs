#!/usr/bin/env node
import process from 'node:process';
import { runNew } from './i18nCli.ts';

const args = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const code = args[0];

if (!code) {
  console.error('Usage: npm run i18n:new <code> [--name "Native Name"] [--english "English Name"]');
  process.exit(1);
}

const nameIdx = process.argv.indexOf('--name');
const nativeName = nameIdx >= 0 ? process.argv[nameIdx + 1] : undefined;

const englishIdx = process.argv.indexOf('--english');
const englishName = englishIdx >= 0 ? process.argv[englishIdx + 1] : undefined;

const { exitCode, message } = await runNew(undefined, code, { nativeName, englishName });
console.log(message);
process.exit(exitCode);
