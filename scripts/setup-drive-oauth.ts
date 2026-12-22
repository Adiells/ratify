#!/usr/bin/env node
/**
 * One-time Google Drive OAuth2 setup for Ratify.
 *
 * Usage:
 *   npx tsx scripts/setup-drive-oauth.ts [--folder-id <drive-folder-id>]
 *
 * Reads GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET from the environment or from
 * a .env file. Uses only the minimal https://www.googleapis.com/auth/drive.file
 * scope, prints the resulting refresh token and folder id to stdout, and never
 * writes credentials to disk.
 */

import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';

const CALLBACK_HOST = '127.0.0.1';
const CALLBACK_PORT = 53682;
const CALLBACK_PATH = '/oauth2callback';
const REDIRECT_URI = `http://${CALLBACK_HOST}:${CALLBACK_PORT}${CALLBACK_PATH}`;
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE_FOLDER_NAME = 'Ratify - Comprovantes Spotify';
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';

interface CliOptions {
  folderId: string | null;
  help: boolean;
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  error?: string;
  error_description?: string;
}

interface DriveFile {
  id?: string;
  name?: string;
  mimeType?: string;
  trashed?: boolean;
}

function printHelp(): void {
  console.log(`Ratify Google Drive OAuth2 setup

Usage:
  npx tsx scripts/setup-drive-oauth.ts [--folder-id <drive-folder-id>]

Options:
  --folder-id <id>  Reuse an existing Drive folder id instead of creating one.
  -h, --help        Show this help message.

Prerequisites:
  1. Enable the Google Drive API in your Google Cloud project.
  2. Create an OAuth 2.0 Client ID (Web application type) and add this exact
     authorized redirect URI:
       ${REDIRECT_URI}
  3. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the environment or .env.

The script requests only the minimal ${DRIVE_SCOPE} scope.`);
}

function parseArgs(argv: string[]): CliOptions {
  let folderId: string | null = null;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (arg === '--folder-id' || arg.startsWith('--folder-id=')) {
      let value: string | undefined;
      if (arg.includes('=')) {
        value = arg.slice(arg.indexOf('=') + 1);
      } else {
        value = argv[i + 1];
        i += 1;
      }
      if (!value || value.startsWith('--')) {
        throw new Error('--folder-id requires a value');
      }
      folderId = value.trim();
      if (!folderId) {
        throw new Error('--folder-id requires a non-empty value');
      }
      continue;
    }
    if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    }
    throw new Error(`Unexpected argument: ${arg}`);
  }

  return { folderId, help };
}

function getDotEnvCandidates(): string[] {
  const candidates = new Set<string>();
  candidates.add(resolve(process.cwd(), '.env'));

  const executable = process.argv[1];
  if (executable) {
    const scriptDir = dirname(resolve(executable));
    candidates.add(resolve(scriptDir, '.env'));
    candidates.add(resolve(scriptDir, '..', '.env'));
  }

  return [...candidates];
}

function loadDotEnv(): void {
  for (const file of getDotEnvCandidates()) {
    if (!existsSync(file)) continue;

    const content = readFileSync(file, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;

      const assignment = line.startsWith('export ')
        ? line.slice('export '.length).trim()
        : line;
      const separator = assignment.indexOf('=');
      if (separator <= 0) continue;

      const key = assignment.slice(0, separator).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

      let value = assignment.slice(separator + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        const quote = value[0];
        value = value.slice(1, -1);
        if (quote === '"') {
          value = value
            .replace(/\\n/g, '\n')
            .replace(/\\r/g, '\r')
            .replace(/\\"/g, '"');
        }
      } else {
        const inlineComment = value.indexOf(' #');
        if (inlineComment >= 0) {
          value = value.slice(0, inlineComment).trim();
        }
      }

      if (process.env[key] === undefined || process.env[key] === '') {
        process.env[key] = value;
      }
    }
  }
}

function formatErrorBody(status: number, body: string): string {
  const trimmed = body.trim();
  if (!trimmed) return `HTTP ${status}`;
  return `HTTP ${status}: ${trimmed.slice(0, 800)}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function htmlPage(title: string, message: string): string {
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message);
  return `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><title>${safeTitle}</title></head>
<body style="font-family: system-ui, sans-serif; max-width: 42rem; margin: 4rem auto; padding: 0 1rem;">
  <h1>${safeTitle}</h1>
  <p>${safeMessage}</p>
</body>
</html>`;
}

async function exchangeCodeForTokens(params: {
  clientId: string;
  clientSecret: string;
  code: string;
}): Promise<{ accessToken: string; refreshToken: string }> {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      code: params.code,
      client_id: params.clientId,
      client_secret: params.clientSecret,
      redirect_uri: REDIRECT_URI,
      grant_type: 'authorization_code',
    }),
  });

  const bodyText = await response.text();
  let data: TokenResponse = {};
  try {
    data = JSON.parse(bodyText) as TokenResponse;
  } catch {
    // Keep the empty object so the error below includes the raw body.
  }

  if (!response.ok) {
    const reason = data.error_description || data.error || bodyText;
    throw new Error(`Google token exchange failed (${response.status}): ${reason}`);
  }

  if (!data.access_token) {
    throw new Error('Google token exchange did not return an access_token');
  }
  if (!data.refresh_token) {
    throw new Error(
      'Google token exchange did not return a refresh_token. ' +
        'Revoke the app access at https://myaccount.google.com/permissions and run this setup again.',
    );
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
  };
}

async function resolveFolderId(params: {
  accessToken: string;
  existingFolderId: string | null;
}): Promise<{ folderId: string; folderName: string; reused: boolean }> {
  const headers = {
    Authorization: `Bearer ${params.accessToken}`,
  };

  if (params.existingFolderId) {
    const folderId = params.existingFolderId;
    const response = await fetch(
      `${DRIVE_FILES_URL}/${encodeURIComponent(folderId)}?fields=id,name,mimeType,trashed`,
      { headers },
    );
    const bodyText = await response.text();
    if (!response.ok) {
      throw new Error(
        `Could not access --folder-id ${folderId} (${formatErrorBody(response.status, bodyText)}). ` +
          'With the drive.file scope, the folder must be accessible to this OAuth client.',
      );
    }

    let folder: DriveFile = {};
    try {
      folder = JSON.parse(bodyText) as DriveFile;
    } catch {
      // Fall through to validation errors below.
    }

    if (folder.mimeType !== 'application/vnd.google-apps.folder') {
      throw new Error(`Drive file ${folderId} is not a folder`);
    }
    if (folder.trashed) {
      throw new Error(`Drive folder ${folderId} is in the trash`);
    }

    return {
      folderId: folder.id || folderId,
      folderName: folder.name || DRIVE_FOLDER_NAME,
      reused: true,
    };
  }

  const response = await fetch(`${DRIVE_FILES_URL}?fields=id,name,mimeType`, {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  const bodyText = await response.text();
  if (!response.ok) {
    throw new Error(
      `Could not create Drive folder (${formatErrorBody(response.status, bodyText)})`,
    );
  }

  let folder: DriveFile = {};
  try {
    folder = JSON.parse(bodyText) as DriveFile;
  } catch {
    // Validation below reports the missing id.
  }

  if (!folder.id) {
    throw new Error('Drive API created a folder but did not return an id');
  }

  return {
    folderId: folder.id,
    folderName: folder.name || DRIVE_FOLDER_NAME,
    reused: false,
  };
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  loadDotEnv();

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error(
      'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set in the environment or .env file',
    );
  }

  const state = randomBytes(24).toString('hex');

  let resolveCode!: (code: string) => void;
  let rejectCode!: (error: Error) => void;
  const codePromise = new Promise<string>((resolvePromise, rejectPromise) => {
    resolveCode = resolvePromise;
    rejectCode = rejectPromise;
  });

  let handled = false;
  const finish = (error: Error | null, code?: string): void => {
    if (handled) return;
    handled = true;
    if (error) {
      rejectCode(error);
    } else if (code) {
      resolveCode(code);
    } else {
      rejectCode(new Error('OAuth callback did not include an authorization code'));
    }
  };

  const server = createServer((request, response) => {
    try {
      const requestUrl = new URL(request.url ?? '/', REDIRECT_URI);
      if (requestUrl.pathname !== CALLBACK_PATH) {
        response.writeHead(404, {
          'Content-Type': 'text/plain; charset=utf-8',
          Connection: 'close',
        });
        response.end('Not found');
        return;
      }

      const oauthError = requestUrl.searchParams.get('error');
      if (oauthError) {
        const description =
          requestUrl.searchParams.get('error_description') || oauthError;
        response.writeHead(400, {
          'Content-Type': 'text/html; charset=utf-8',
          Connection: 'close',
        });
        response.end(
          htmlPage(
            'Falha na autorização',
            `O Google retornou um erro: ${description}. Volte ao terminal para tentar novamente.`,
          ),
        );
        finish(new Error(`Google authorization failed: ${description}`));
        return;
      }

      const returnedState = requestUrl.searchParams.get('state');
      if (!returnedState || returnedState !== state) {
        response.writeHead(400, {
          'Content-Type': 'text/html; charset=utf-8',
          Connection: 'close',
        });
        response.end(
          htmlPage(
            'Falha na autorização',
            'O parâmetro state não confere. Volte ao terminal e tente novamente.',
          ),
        );
        finish(new Error('OAuth state mismatch in callback'));
        return;
      }

      const code = requestUrl.searchParams.get('code');
      if (!code) {
        response.writeHead(400, {
          'Content-Type': 'text/html; charset=utf-8',
          Connection: 'close',
        });
        response.end(
          htmlPage(
            'Falha na autorização',
            'O callback não trouxe o código de autorização. Volte ao terminal e tente novamente.',
          ),
        );
        finish(new Error('OAuth callback did not include a code'));
        return;
      }

      response.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        Connection: 'close',
      });
      response.end(
        htmlPage(
          'Autorização concluída',
          'A conta do Google Drive foi autorizada. Você já pode fechar esta aba e voltar ao terminal.',
        ),
      );
      finish(null, code);
    } catch (error) {
      response.writeHead(500, {
        'Content-Type': 'text/plain; charset=utf-8',
        Connection: 'close',
      });
      response.end('Internal error');
      finish(error instanceof Error ? error : new Error(String(error)));
    }
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    const onError = (error: Error): void => rejectListen(error);
    server.once('error', onError);
    server.listen(CALLBACK_PORT, CALLBACK_HOST, () => {
      server.off('error', onError);
      resolveListen();
    });
  });

  const authorizationUrl = new URL(GOOGLE_AUTH_URL);
  authorizationUrl.searchParams.set('client_id', clientId);
  authorizationUrl.searchParams.set('redirect_uri', REDIRECT_URI);
  authorizationUrl.searchParams.set('response_type', 'code');
  authorizationUrl.searchParams.set('scope', DRIVE_SCOPE);
  authorizationUrl.searchParams.set('access_type', 'offline');
  authorizationUrl.searchParams.set('prompt', 'consent');
  authorizationUrl.searchParams.set('state', state);

  console.log('Open this URL in your browser and approve access to Google Drive:\n');
  console.log(authorizationUrl.toString());
  console.log(`\nWaiting for the OAuth callback on ${REDIRECT_URI} ...`);

  let code: string;
  try {
    code = await codePromise;
  } finally {
    await new Promise<void>((resolveClose) => {
      server.close(() => resolveClose());
    });
  }

  const { accessToken, refreshToken } = await exchangeCodeForTokens({
    clientId,
    clientSecret,
    code,
  });

  const folder = await resolveFolderId({
    accessToken,
    existingFolderId: options.folderId,
  });

  console.log(
    `\nDrive folder ${folder.reused ? 'reused' : 'created'}: ${folder.folderName} (${folder.folderId})`,
  );
  console.log('\nAdd these environment variables to Vercel / Cloud Run (server-side only):\n');
  console.log(`GOOGLE_DRIVE_REFRESH_TOKEN=${refreshToken}`);
  console.log(`GOOGLE_DRIVE_FOLDER_ID=${folder.folderId}`);
  console.log(
    '\nIMPORTANT: Keep the Google Cloud OAuth Consent Screen in "Production" mode. ' +
      'In "Testing" mode, Google expires refresh tokens after 7 days and receipt uploads will stop working. ' +
      'If the token already expired, set the app to Production and run this setup again.',
  );
  console.log(
    '\nDo not commit these values or expose them to the browser. Keep them only in server-side secret storage.',
  );
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Error: ${message}`);
  process.exitCode = 1;
});
