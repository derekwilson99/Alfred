// Catches the emails the app sends during browser tests. GET /?to=<address> returns the newest one.
import { createServer } from 'node:http';
import { SMTPServer } from 'smtp-server';

const [smtpPort, httpPort] = process.argv.slice(2).map(Number);
const latest = new Map<string, string>();

new SMTPServer({
  authOptional: true, disableReverseLookup: true, disabledCommands: ['STARTTLS', 'AUTH'],
  async onData(stream, session, done) {
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    // Undo quoted-printable line wrapping, which would cut links in two.
    const raw = Buffer.concat(chunks).toString().replace(/=\r\n/g, '').replace(/=3D/g, '=');
    for (const { address } of session.envelope.rcptTo) latest.set(address, raw);
    done();
  },
}).listen(smtpPort, '127.0.0.1');

createServer((req, res) => {
  const to = new URL(req.url!, 'http://localhost').searchParams.get('to');
  res.end(to ? latest.get(to) ?? '' : 'ok');
}).listen(httpPort, '127.0.0.1');
