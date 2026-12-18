import { spawn } from 'node:child_process';

/** Reads the text in an image with the tesseract command (installed in the Docker image). Rejects with code 501 when it isn't installed. */
export function ocr(image, { bin = process.env.GARAGE_TESSERACT || 'tesseract', timeout = 120_000 } = {}) {
  return new Promise((ok, fail) => {
    const p = spawn(bin, ['stdin', 'stdout', '-l', 'eng'], { stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [], err = [];
    const t = setTimeout(() => p.kill('SIGKILL'), timeout);
    p.stdout.on('data', c => out.push(c));
    p.stderr.on('data', c => err.push(c));
    p.stdin.on('error', () => {}); // the process can exit before taking all of stdin; close below reports why
    p.on('error', e => { clearTimeout(t); fail(Object.assign(new Error(e.code === 'ENOENT' ? 'OCR isn’t installed on this server.' : e.message), { code: e.code === 'ENOENT' ? 501 : 500 })); });
    p.on('close', code => { clearTimeout(t); if (code === 0) ok(Buffer.concat(out).toString('utf8')); else fail(Object.assign(new Error('Couldn’t read the text in that image.'), { code: 422, detail: Buffer.concat(err).toString('utf8').slice(0, 300) })); });
    p.stdin.end(image);
  });
}
