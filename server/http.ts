// Small helpers for the API routes, so every route answers and fails in the same way.
import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express';
import fs from 'node:fs';
import multer from 'multer';
import { kindOf } from './media';

/** An error with its own HTTP status. Any other error becomes a 400 with its message. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** A route that answers with whatever `fn` returns, as JSON. What it throws becomes `{ error: message }`. */
export const handle =
  (fn: (req: Request, res: Response) => unknown): RequestHandler =>
  async (req, res, next) => {
    try {
      res.json((await fn(req, res)) ?? { ok: true });
    } catch (e) {
      next(e);
    }
  };

export const sendError: ErrorRequestHandler = (e, _req, res, next) => {
  if (res.headersSent) return next(e);
  // Expected failures are plain Errors with a message for the user. Anything else is a mistake in the code.
  if (e instanceof TypeError || e instanceof ReferenceError || e instanceof RangeError) console.error(e);
  res.status(typeof e?.status === 'number' ? e.status : 400).json({ error: String(e?.message ?? e) });
};

/** Accept uploaded media files. `folder` says where each one goes and `fileName` what it is called there. */
export const mediaUpload = (folder: (req: Request) => string, fileName: (req: Request, original: string) => string) =>
  multer({
    storage: multer.diskStorage({
      destination: (req, _file, cb) => {
        const dir = folder(req);
        fs.mkdirSync(dir, { recursive: true });
        cb(null, dir);
      },
      filename: (req, file, cb) => cb(null, fileName(req, file.originalname)),
    }),
    defParamCharset: 'utf8', // file names arrive as UTF-8
    fileFilter: (_req, file, cb) => cb(null, !!kindOf(file.originalname)),
    limits: { fileSize: 4 * 1024 ** 3 },
  });
