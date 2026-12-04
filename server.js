const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const ROOT_DIR = path.resolve(__dirname);

// Explicit allowlist of client assets — never expose server.js, package.json, etc.
const ALLOWED_ASSETS = new Map([
    ['/', { file: 'index.html', contentType: 'text/html; charset=utf-8' }],
    ['/index.html', { file: 'index.html', contentType: 'text/html; charset=utf-8' }],
    ['/logit_lens_grid_sweep.json', { file: 'logit_lens_grid_sweep.json', contentType: 'application/json; charset=utf-8' }],
]);

function resolveAllowedAsset(rawUrl, rootDir = ROOT_DIR) {
    if (typeof rawUrl !== 'string' || rawUrl.includes('\0')) {
        return { status: 403, error: 'Forbidden' };
    }

    const rawPath = rawUrl.split(/[?#]/)[0];
    if (/(?:%00|%5c|\\)/i.test(rawPath)) {
        return { status: 403, error: 'Forbidden' };
    }

    let decodedRawPath;
    try {
        decodedRawPath = decodeURIComponent(rawPath);
    } catch {
        return { status: 400, error: 'Bad Request' };
    }

    if (
        decodedRawPath.includes('\0') ||
        decodedRawPath.includes('\\') ||
        rawPath.split('/').some((seg) => seg === '..' || seg.toLowerCase().includes('%2e')) ||
        decodedRawPath.split('/').some((seg) => seg === '..')
    ) {
        return { status: 403, error: 'Forbidden' };
    }

    let pathname;
    try {
        pathname = decodeURIComponent(new URL(rawUrl, 'http://localhost').pathname);
    } catch {
        return { status: 400, error: 'Bad Request' };
    }

    const entry = ALLOWED_ASSETS.get(pathname);
    if (!entry) {
        return { status: 404, error: 'Not Found' };
    }

    const resolvedRoot = path.resolve(rootDir);
    const filePath = path.resolve(resolvedRoot, entry.file);
    if (!filePath.startsWith(resolvedRoot + path.sep)) {
        return { status: 403, error: 'Forbidden' };
    }

    return { status: 200, filePath, contentType: entry.contentType };
}

function createRequestHandler(rootDir = ROOT_DIR) {
    return (req, res) => {
        if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
            res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
            return res.end('Method Not Allowed');
        }

        const resolved = resolveAllowedAsset(req.url || '/', rootDir);
        if (resolved.status !== 200) {
            res.writeHead(resolved.status, { 'Content-Type': 'text/plain; charset=utf-8' });
            return res.end(resolved.error);
        }

        fs.readFile(resolved.filePath, (err, data) => {
            if (err) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                return res.end('Not Found');
            }
            res.writeHead(200, { 'Content-Type': resolved.contentType });
            if (req.method === 'HEAD') {
                return res.end();
            }
            res.end(data);
        });
    };
}

function createServer(rootDir = ROOT_DIR) {
    const handler = createRequestHandler(rootDir);
    try {
        const express = require('express');
        const app = express();
        app.disable('x-powered-by');
        app.use(handler);
        return app;
    } catch {
        return http.createServer(handler);
    }
}

if (require.main === module) {
    const server = createServer();
    server.listen(PORT, '0.0.0.0', () => {
        console.log(`Server running on port ${PORT}`);
    });
}

module.exports = {
    ALLOWED_ASSETS,
    resolveAllowedAsset,
    createRequestHandler,
    createServer,
};

