import type { NextFunction, Request, Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';

const FILES_DIR = path.resolve(process.cwd(), 'src', 'uploads', 'files');
const CHUNK_SIZE = 1024 * 1024; // 1 MB per chunk for progressive streaming

const RANGE_HEADER_REGEX = /^bytes=(\d*)-(\d*)$/;

function setCommonStreamHeaders(
  res: Response,
  ext: string,
  lastModified: Date,
) {
  if (ext) {
    res.type(ext);
  }
  if (!res.getHeader('Content-Type')) {
    res.setHeader('Content-Type', 'application/octet-stream');
  }
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Last-Modified', lastModified.toUTCString());
  res.setHeader('Cache-Control', 'public, max-age=86400');
  // Prevent reverse proxies (e.g. Nginx) from buffering the whole file before sending chunks
  res.setHeader('X-Accel-Buffering', 'no');
}

function sendRangeNotSatisfiable(res: Response, fileSize: number) {
  res.status(416);
  res.setHeader('Content-Range', `bytes */${fileSize}`);
  res.setHeader('Accept-Ranges', 'bytes');
  res.end();
}

function pipeStream(
  filePath: string,
  res: Response,
  options?: { start: number; end: number },
) {
  const stream = fs.createReadStream(filePath, options);

  const cleanup = () => {
    if (!stream.destroyed) {
      stream.destroy();
    }
  };

  res.on('close', cleanup);
  stream.on('error', (err) => {
    cleanup();
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: 'Failed to stream file' });
    } else if (!res.destroyed) {
      res.destroy(err);
    }
  });

  stream.pipe(res);
}

export async function videoStreamMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next();
  }

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(req.path);
  } catch {
    return res.status(400).json({ success: false, message: 'Invalid file path' });
  }

  const relativePath = decodedPath.replace(/^\/+/, '');
  if (!relativePath) {
    return next();
  }

  const filePath = path.resolve(FILES_DIR, relativePath);
  if (!filePath.startsWith(FILES_DIR + path.sep)) {
    return res.status(403).json({ success: false, message: 'Access denied' });
  }

  let stat: fs.Stats;
  try {
    stat = await fs.promises.stat(filePath);
  } catch (err: any) {
    if (err?.code === 'ENOENT' || err?.code === 'ENOTDIR') {
      return res.status(404).json({ success: false, message: 'File not found' });
    }
    return res.status(500).json({ success: false, message: 'Failed to read file' });
  }

  if (!stat.isFile()) {
    return res.status(404).json({ success: false, message: 'File not found' });
  }

  const ext = path.extname(relativePath).toLowerCase();
  const fileSize = stat.size;
  const rangeHeader = req.headers.range;

  if (!rangeHeader) {
    res.status(200);
    setCommonStreamHeaders(res, ext, stat.mtime);
    res.setHeader('Content-Length', String(fileSize));

    if (req.method === 'HEAD' || fileSize === 0) {
      return res.end();
    }

    return pipeStream(filePath, res);
  }

  const match = RANGE_HEADER_REGEX.exec(rangeHeader.trim());
  if (!match || (match[1] === '' && match[2] === '')) {
    // Ignore unsupported/multi-range headers and serve full stream per RFC 9110
    res.status(200);
    setCommonStreamHeaders(res, ext, stat.mtime);
    res.setHeader('Content-Length', String(fileSize));

    if (req.method === 'HEAD' || fileSize === 0) {
      return res.end();
    }

    return pipeStream(filePath, res);
  }

  if (fileSize === 0) {
    return sendRangeNotSatisfiable(res, fileSize);
  }

  const [, startStr, endStr] = match;
  let start: number;
  let end: number;

  if (startStr === '') {
    const suffixLength = Number(endStr);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
      return sendRangeNotSatisfiable(res, fileSize);
    }
    start = Math.max(fileSize - suffixLength, 0);
    end = fileSize - 1;
  } else {
    start = Number(startStr);
    if (!Number.isSafeInteger(start) || start < 0 || start >= fileSize) {
      return sendRangeNotSatisfiable(res, fileSize);
    }

    if (endStr !== '') {
      const requestedEnd = Number(endStr);
      if (!Number.isSafeInteger(requestedEnd) || requestedEnd < start) {
        return sendRangeNotSatisfiable(res, fileSize);
      }
      end = Math.min(requestedEnd, fileSize - 1, start + CHUNK_SIZE - 1);
    } else {
      end = Math.min(start + CHUNK_SIZE - 1, fileSize - 1);
    }
  }

  const contentLength = end - start + 1;

  res.status(206);
  setCommonStreamHeaders(res, ext, stat.mtime);
  res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
  res.setHeader('Content-Length', String(contentLength));

  if (req.method === 'HEAD') {
    return res.end();
  }

  return pipeStream(filePath, res, { start, end });
}
