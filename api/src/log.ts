import { pino, stdTimeFunctions, type DestinationStream, type Logger } from "pino";

const SENSITIVE = ["cookie", "authorization", "token", "sub", "googleSub", "notes", "password"];

export function createLogger(destination?: DestinationStream): Logger {
  const options = {
    base: null,
    timestamp: stdTimeFunctions.isoTime,
    formatters: { level: (level: string) => ({ level }) },
    // Segunda barrera: lo sensible no se registra, y si se cuela, sale censurado.
    redact: SENSITIVE.flatMap((name) => [name, `*.${name}`]),
  };
  return destination ? pino(options, destination) : pino(options);
}
