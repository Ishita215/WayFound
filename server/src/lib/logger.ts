import { pino } from 'pino';
import { config, isTest } from '../config.ts';

export const logger = pino({
  level: isTest ? 'silent' : config.LOG_LEVEL,
  redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
});
