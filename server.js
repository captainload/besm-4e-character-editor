const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3000;
const MIME_TYPES = {
  '.html': 'text/html; charset=UTF-8',
  '.css': 'text/css; charset=UTF-8',
  '.js': 'application/javascript; charset=UTF-8',
  '.json': 'application/json; charset=UTF-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml'
};

const server = http.createServer((req, res) => {
  let reqPath = req.url.split('?')[0];

  // Local API: Query default export directory
  if (req.method === 'GET' && reqPath === '/api/export-info') {
    const defaultExportDir = path.join(__dirname, 'exports');
    res.writeHead(200, { 'Content-Type': 'application/json; charset=UTF-8' });
    res.end(JSON.stringify({ ok: true, defaultExportDir, appDir: __dirname }));
    return;
  }

  // Local API: Save exported PDF directly to disk (supplants native browser save dialog)
  if (req.method === 'POST' && reqPath === '/api/export-pdf') {
    const chunks = [];
    let totalBytes = 0;
    const MAX_BYTES = 50 * 1024 * 1024; // 50 MB limit
    let aborted = false;

    req.on('data', chunk => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BYTES) {
        aborted = true;
        res.writeHead(413, { 'Content-Type': 'application/json; charset=UTF-8' });
        res.end(JSON.stringify({ ok: false, error: 'PDF payload too large' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (aborted) return;
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const rawName = (body.filename || 'character.pdf').toString().trim();
        let safeFilename = path.basename(rawName).replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim() || 'character.pdf';
        if (!safeFilename.toLowerCase().endsWith('.pdf')) {
          safeFilename += '.pdf';
        }

        const rawFolder = (body.folderPath || '').toString().trim();
        const targetDir = rawFolder
          ? (path.isAbsolute(rawFolder) ? rawFolder : path.resolve(__dirname, rawFolder))
          : path.join(__dirname, 'exports');

        if (!body.pdfBase64 || typeof body.pdfBase64 !== 'string') {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=UTF-8' });
          res.end(JSON.stringify({ ok: false, error: 'Missing PDF data' }));
          return;
        }

        fs.mkdirSync(targetDir, { recursive: true });
        const fullPath = path.join(targetDir, safeFilename);
        const pdfBuffer = Buffer.from(body.pdfBase64, 'base64');
        fs.writeFileSync(fullPath, pdfBuffer);

        res.writeHead(200, { 'Content-Type': 'application/json; charset=UTF-8' });
        res.end(JSON.stringify({ ok: true, filename: safeFilename, savedPath: fullPath }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=UTF-8' });
        res.end(JSON.stringify({ ok: false, error: err.message || 'Failed to save PDF' }));
      }
    });
    return;
  }

  if (reqPath === '/' || reqPath === '') {
    reqPath = '/index.html';
  }

  const filePath = path.join(__dirname, reqPath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, content) => {
    if (err) {
      if (err.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('404 Not Found');
      } else {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end(`Server Error: ${err.code}`);
      }
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content);
    }
  });
});

server.listen(PORT, () => {
  console.log(`\n======================================================`);
  console.log(`BESM 4E: Character Architect Server Running!`);
  console.log(`Open in browser: http://localhost:${PORT}`);
  console.log(`======================================================\n`);
});
