#!/usr/bin/env node
/**
 * 零依赖本地静态服务器：npm start
 * 默认 http://localhost:5173；端口被占用时自动尝试下一个，最多到 5193。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { translateText } from './translate-providers.mjs';
import { loadLlmConfig, publicLlmStatus, callLlmRewrite } from './llm-rewrite.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const HOST = process.env.HOST || '127.0.0.1';
const BASE_PORT = Number(process.env.PORT) || 5173;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.txt': 'text/plain; charset=utf-8',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(body);
}

function resolveSafe(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath.split('?')[0]);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const relative = decoded.replace(/^\/+/, '');
  const target = path.resolve(ROOT, relative);
  if (target !== ROOT && !target.startsWith(ROOT + path.sep)) return null;
  return target;
}

const translateCache = new Map();

function sendJson(res, status, data) {
  send(res, status, JSON.stringify(data), {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
}

function readBody(req, limit = 16384) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** 本机翻译代理：浏览器把待翻译句子与方向 POST 过来，由 Node 端调用翻译上游，避免跨域与密钥暴露。 */
async function handleTranslate(req, res) {
  let raw;
  try {
    raw = await readBody(req);
  } catch {
    sendJson(res, 413, { ok: false, error: 'Request body too large (max 16 KB)' });
    return;
  }
  let payload;
  try {
    payload = JSON.parse(raw || '{}');
  } catch {
    sendJson(res, 400, { ok: false, error: 'Invalid JSON' });
    return;
  }
  const text = typeof payload.text === 'string' ? payload.text.trim() : '';
  const from = typeof payload.from === 'string' && payload.from ? payload.from : 'en';
  const to = typeof payload.to === 'string' && payload.to ? payload.to : 'zh-CN';
  if (!text) {
    sendJson(res, 400, { ok: false, error: 'Missing text' });
    return;
  }
  if (text.length > 2000) {
    sendJson(res, 413, { ok: false, error: 'Text too long (max 2000 characters)' });
    return;
  }
  const key = `${from}|${to}|${text}`;
  if (translateCache.has(key)) {
    sendJson(res, 200, { ok: true, ...translateCache.get(key), cached: true });
    return;
  }
  try {
    const result = await translateText(text, { from, to, timeoutMs: 7000 });
    if (translateCache.size >= 200) translateCache.clear();
    translateCache.set(key, result);
    sendJson(res, 200, { ok: true, ...result });
  } catch (err) {
    sendJson(res, 502, {
      ok: false,
      error: 'Translation service unavailable',
      detail: String(err?.message || err),
    });
  }
}

/** 可选的大模型风格改写代理：未配置密钥时返回 503，由界面回退到基础译文。 */
async function handleRewrite(req, res) {
  let raw;
  try {
    raw = await readBody(req, 65536);
  } catch {
    sendJson(res, 413, { ok: false, error: 'Request body too large (max 64 KB)' });
    return;
  }
  let payload;
  try {
    payload = JSON.parse(raw || '{}');
  } catch {
    sendJson(res, 400, { ok: false, error: 'Invalid JSON' });
    return;
  }
  const text = typeof payload.text === 'string' ? payload.text.trim() : '';
  if (!text) {
    sendJson(res, 400, { ok: false, error: 'Missing text' });
    return;
  }
  if (text.length > 2000) {
    sendJson(res, 413, { ok: false, error: 'Text too long (max 2000 characters)' });
    return;
  }
  const config = loadLlmConfig();
  if (!config.configured) {
    sendJson(res, 503, {
      ok: false,
      error: 'LLM_NOT_CONFIGURED',
      message: 'LLM is not configured on the local server',
    });
    return;
  }
  try {
    const result = await callLlmRewrite(payload, config);
    sendJson(res, 200, { ok: true, ...result });
  } catch (err) {
    const status = err?.code === 'LLM_NOT_CONFIGURED' ? 503 : 502;
    sendJson(res, status, {
      ok: false,
      error: err?.code || 'LLM_REWRITE_FAILED',
      detail: String(err?.message || err).slice(0, 300),
    });
  }
}

const server = http.createServer((req, res) => {
  const pathname = (req.url || '/').split('?')[0];
  if (pathname === '/api/translate') {
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
      return;
    }
    handleTranslate(req, res);
    return;
  }
  if (pathname === '/api/rewrite') {
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
      return;
    }
    handleRewrite(req, res);
    return;
  }
  if (pathname === '/api/llm-status') {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
      return;
    }
    sendJson(res, 200, { ok: true, ...publicLlmStatus(loadLlmConfig()) });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(res, 405, 'Method Not Allowed', { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
    return;
  }

  const urlPath = (req.url || '/').split('?')[0];
  let filePath = resolveSafe(urlPath);
  if (!filePath) {
    send(res, 400, 'Bad Request', { 'Content-Type': 'text/plain; charset=utf-8' });
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (!err && stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
    const rel = path.relative(ROOT, filePath);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      send(res, 403, 'Forbidden', { 'Content-Type': 'text/plain; charset=utf-8' });
      return;
    }
    fs.stat(filePath, (statErr, fileStat) => {
      if (statErr || !fileStat.isFile()) {
        send(res, 404, '404 Not Found', { 'Content-Type': 'text/plain; charset=utf-8' });
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      const type = MIME[ext] || 'application/octet-stream';
      const headers = {
        'Content-Type': type,
        'Content-Length': fileStat.size,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
      };
      // 音频支持 Range，便于浏览器拖动进度
      const range = req.headers.range;
      if (range && /^bytes=\d*-\d*$/.test(range)) {
        const [startStr, endStr] = range.replace('bytes=', '').split('-');
        let start = startStr === '' ? null : Number(startStr);
        let end = endStr === '' ? null : Number(endStr);
        if (start === null && end !== null) {
          start = Math.max(0, fileStat.size - end);
          end = fileStat.size - 1;
        } else {
          start = start ?? 0;
          end = end ?? fileStat.size - 1;
        }
        if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= fileStat.size) {
          send(res, 416, '', { 'Content-Range': `bytes */${fileStat.size}` });
          return;
        }
        end = Math.min(end, fileStat.size - 1);
        res.writeHead(206, {
          ...headers,
          'Content-Range': `bytes ${start}-${end}/${fileStat.size}`,
          'Content-Length': end - start + 1,
          'Cache-Control': 'no-store',
        });
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
      res.writeHead(200, headers);
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(filePath).pipe(res);
    });
  });
});

function listen(port, attemptsLeft = 20) {
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && attemptsLeft > 0) {
      listen(port + 1, attemptsLeft - 1);
    } else {
      console.error(`启动失败：${err.message}`);
      process.exit(1);
    }
  });
  server.listen(port, HOST, () => {
    console.log('TermPilot · 同传术语副驾');
    console.log(`本地地址：http://localhost:${port}`);
    console.log('按 Control + C 停止服务器。');
  });
}

listen(BASE_PORT);
