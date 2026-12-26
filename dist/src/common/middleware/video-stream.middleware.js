"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.videoStreamMiddleware = videoStreamMiddleware;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const FILES_DIR = path.resolve(process.cwd(), 'src', 'uploads', 'files');
const CHUNK_SIZE = 1024 * 1024;
const RANGE_HEADER_REGEX = /^bytes=(\d*)-(\d*)$/;
function setCommonStreamHeaders(res, ext, lastModified) {
    if (ext) {
        res.type(ext);
    }
    if (!res.getHeader('Content-Type')) {
        res.setHeader('Content-Type', 'application/octet-stream');
    }
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Last-Modified', lastModified.toUTCString());
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Accel-Buffering', 'no');
}
function sendRangeNotSatisfiable(res, fileSize) {
    res.status(416);
    res.setHeader('Content-Range', `bytes */${fileSize}`);
    res.setHeader('Accept-Ranges', 'bytes');
    res.end();
}
function pipeStream(filePath, res, options) {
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
        }
        else if (!res.destroyed) {
            res.destroy(err);
        }
    });
    stream.pipe(res);
}
async function videoStreamMiddleware(req, res, next) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        return next();
    }
    let decodedPath;
    try {
        decodedPath = decodeURIComponent(req.path);
    }
    catch {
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
    let stat;
    try {
        stat = await fs.promises.stat(filePath);
    }
    catch (err) {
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
    let start;
    let end;
    if (startStr === '') {
        const suffixLength = Number(endStr);
        if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
            return sendRangeNotSatisfiable(res, fileSize);
        }
        start = Math.max(fileSize - suffixLength, 0);
        end = fileSize - 1;
    }
    else {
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
        }
        else {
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
//# sourceMappingURL=video-stream.middleware.js.map