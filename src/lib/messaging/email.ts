import net from 'node:net';
import tls from 'node:tls';
import type { SendMessageResult } from './types';

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

class SmtpClientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SmtpClientError';
  }
}

export function formatMimeMessage(params: {
  from: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
}): string {
  const safeSubject = params.subject.replace(/[\r\n]+/g, ' ');
  const dateHeader = new Date().toUTCString();
  const baseHeaders = [
    `From: ${params.from}`,
    `To: ${params.to}`,
    `Subject: =?UTF-8?B?${Buffer.from(safeSubject, 'utf8').toString('base64')}?=`,
    `Date: ${dateHeader}`,
    'MIME-Version: 1.0',
  ];

  if (!params.html) {
    return [
      ...baseHeaders,
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(params.text, 'utf8').toString('base64'),
    ].join('\r\n');
  }

  const boundary = `stillwater_${Date.now().toString(16)}`;
  return [
    ...baseHeaders,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(params.text, 'utf8').toString('base64'),
    `--${boundary}`,
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(params.html, 'utf8').toString('base64'),
    `--${boundary}--`,
  ].join('\r\n');
}

function readSmtpResponse(socket: net.Socket | tls.TLSSocket): Promise<{ code: number; text: string }> {
  return new Promise((resolve, reject) => {
    let buffer = '';
    const onData = (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/).filter((l) => l.length > 0);
      const last = lines.at(-1);
      if (last && /^\d{3} /.test(last)) {
        cleanup();
        resolve({ code: Number(last.slice(0, 3)), text: buffer.trim() });
      }
    };
    const onErr = (err: Error) => {
      cleanup();
      reject(err);
    };
    const onClose = () => {
      cleanup();
      reject(new SmtpClientError('SMTP connection closed unexpectedly.'));
    };
    const cleanup = () => {
      socket.off('data', onData);
      socket.off('error', onErr);
      socket.off('close', onClose);
    };
    socket.on('data', onData);
    socket.on('error', onErr);
    socket.on('close', onClose);
  });
}

async function sendCommand(
  socket: net.Socket | tls.TLSSocket,
  cmd: string,
  expectedCodes: number[]
): Promise<{ code: number; text: string }> {
  socket.write(`${cmd}\r\n`);
  const resp = await readSmtpResponse(socket);
  if (!expectedCodes.includes(resp.code)) {
    throw new SmtpClientError(`SMTP error on "${cmd.split(' ')[0]}": ${resp.text}`);
  }
  return resp;
}

export async function sendSmtpEmail(params: {
  smtp: SmtpConfig;
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<SendMessageResult> {
  if (process.env.SMTP_DISABLED === '1') {
    return { externalMessageId: `smtp-disabled-${Date.now()}` };
  }
  if (!params.smtp.host || !params.smtp.from) {
    throw new SmtpClientError('SMTP host and From address are required.');
  }

  let socket: net.Socket | tls.TLSSocket = params.smtp.secure
    ? tls.connect({ host: params.smtp.host, port: params.smtp.port, servername: params.smtp.host })
    : net.createConnection({ host: params.smtp.host, port: params.smtp.port });

  socket.setTimeout(15_000, () => {
    socket.destroy(new SmtpClientError('SMTP connection timed out.'));
  });

  try {
    const greeting = await readSmtpResponse(socket);
    if (greeting.code !== 220) {
      throw new SmtpClientError(`Unexpected SMTP greeting: ${greeting.text}`);
    }

    const ehlo = await sendCommand(socket, 'EHLO stillwater.local', [250]);

    if (!params.smtp.secure && /STARTTLS/i.test(ehlo.text)) {
      await sendCommand(socket, 'STARTTLS', [220]);
      socket = await new Promise<tls.TLSSocket>((resolve, reject) => {
        const tlsSock = tls.connect({ socket, servername: params.smtp.host }, () => {
          resolve(tlsSock);
        });
        tlsSock.once('error', reject);
      });
      await sendCommand(socket, 'EHLO stillwater.local', [250]);
    }

    if (params.smtp.user && params.smtp.pass) {
      const authPlain = Buffer.from(`\u0000${params.smtp.user}\u0000${params.smtp.pass}`, 'utf8').toString('base64');
      await sendCommand(socket, `AUTH PLAIN ${authPlain}`, [235]);
    }

    await sendCommand(socket, `MAIL FROM:<${params.smtp.from}>`, [250]);
    await sendCommand(socket, `RCPT TO:<${params.to}>`, [250, 251]);
    await sendCommand(socket, 'DATA', [354]);

    const mime = formatMimeMessage({
      from: params.smtp.from,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });
    const dotStuffed = mime.replace(/^\./gm, '..');
    socket.write(`${dotStuffed}\r\n.\r\n`);
    const dataResp = await readSmtpResponse(socket);
    if (dataResp.code !== 250) {
      throw new SmtpClientError(`SMTP DATA rejected: ${dataResp.text}`);
    }

    await sendCommand(socket, 'QUIT', [221]).catch(() => undefined);
    return { externalMessageId: dataResp.text.slice(0, 120) };
  } finally {
    socket.end();
    socket.destroy();
  }
}
