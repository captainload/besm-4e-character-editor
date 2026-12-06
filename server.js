const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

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

function getDefaultDocumentsDir() {
  const docs = path.join(os.homedir(), 'Documents');
  try {
    if (fs.existsSync(docs) && fs.statSync(docs).isDirectory()) {
      return docs;
    }
  } catch (e) {}
  return os.homedir();
}

function getAvailableDrives() {
  if (process.platform !== 'win32') return ['/'];
  const drives = [];
  for (let code = 65; code <= 90; code++) {
    const letter = String.fromCharCode(code);
    const root = `${letter}:\\`;
    try {
      if (fs.existsSync(root)) drives.push(root);
    } catch (e) {}
  }
  return drives.length > 0 ? drives : ['C:\\'];
}

const server = http.createServer((req, res) => {
  const parsedUrl = new URL(req.url, `http://localhost:${PORT}`);
  let reqPath = parsedUrl.pathname;

  // Local API: Query default export directory (user Documents folder)
  if (req.method === 'GET' && reqPath === '/api/export-info') {
    const defaultExportDir = getDefaultDocumentsDir();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=UTF-8' });
    res.end(JSON.stringify({ ok: true, defaultExportDir, appDir: __dirname, drives: getAvailableDrives() }));
    return;
  }

  // Local API: List directory contents for in-app PDF file tree browser
  if (req.method === 'GET' && reqPath === '/api/list-dir') {
    try {
      const requested = (parsedUrl.searchParams.get('path') || '').trim();
      let candidate = requested
        ? (path.isAbsolute(requested) ? requested : path.resolve(getDefaultDocumentsDir(), requested))
        : getDefaultDocumentsDir();

      // Walk up until we find an existing directory (e.g. if ./exports hasn't been created yet)
      while (candidate && !fs.existsSync(candidate)) {
        const parent = path.dirname(candidate);
        if (parent === candidate) break;
        candidate = parent;
      }
      if (!candidate || !fs.existsSync(candidate) || !fs.statSync(candidate).isDirectory()) {
        candidate = __dirname;
      }

      const currentPath = path.resolve(candidate);
      const parentCandidate = path.dirname(currentPath);
      const parentPath = parentCandidate !== currentPath ? parentCandidate : null;

      const folders = [];
      const pdfFiles = [];
      const dirents = fs.readdirSync(currentPath, { withFileTypes: true });
      for (const entry of dirents) {
        try {
          if (entry.name.startsWith('$') || entry.name === 'System Volume Information') continue;
          const full = path.join(currentPath, entry.name);
          if (entry.isDirectory()) {
            folders.push({ name: entry.name, path: full });
          } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.pdf')) {
            pdfFiles.push({ name: entry.name, path: full });
          }
        } catch (entryErr) {
          // Skip unreadable entries
        }
      }

      folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
      pdfFiles.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

      res.writeHead(200, { 'Content-Type': 'application/json; charset=UTF-8' });
      res.end(JSON.stringify({
        ok: true,
        currentPath,
        parentPath,
        drives: getAvailableDrives(),
        folders,
        pdfFiles
      }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=UTF-8' });
      res.end(JSON.stringify({ ok: false, error: err.message || 'Unable to list directory' }));
    }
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
          ? (path.isAbsolute(rawFolder) ? rawFolder : path.resolve(getDefaultDocumentsDir(), rawFolder))
          : getDefaultDocumentsDir();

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
