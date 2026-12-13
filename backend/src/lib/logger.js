'use strict';

/**
 * Journalisation structurée minimale (JSON sur une ligne).
 * Les champs sensibles sont systématiquement masqués : jamais de mot de passe,
 * de hash, de cookie ou de jeton dans les journaux.
 */
const config = require('../config/env');

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };
const SENSITIVE = /^(password|passwordhash|newpassword|currentpassword|token|sessionid|sid|cookie|authorization|secret)$/i;

const redact = (value, depth = 0) => {
  if (value == null || depth > 4) return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => redact(item, depth + 1));
  if (typeof value === 'object') {
    if (value instanceof Date) return value.toISOString();
    if (Buffer.isBuffer(value)) return '[buffer]';
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = SENSITIVE.test(key) ? '[masqué]' : redact(item, depth + 1);
    }
    return out;
  }
  if (typeof value === 'string' && value.length > 500) return `${value.slice(0, 500)}…`;
  return value;
};

const threshold = LEVELS[config.logLevel] ?? LEVELS.info;

const write = (level, message, meta) => {
  if ((LEVELS[level] ?? 20) < threshold) return;
  const line = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...(meta ? { meta: redact(meta) } : {}),
  };
  const output = level === 'error' || level === 'warn' ? process.stderr : process.stdout;
  output.write(`${JSON.stringify(line)}\n`);
};

module.exports = {
  debug: (message, meta) => write('debug', message, meta),
  info: (message, meta) => write('info', message, meta),
  warn: (message, meta) => write('warn', message, meta),
  error: (message, meta) => write('error', message, meta),
  redact,
};
