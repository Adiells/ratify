import { google } from 'googleapis';
import { Readable } from 'node:stream';
import { config } from '../config.js';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export interface DriveService {
  uploadReceipt(input: { buffer: Buffer; mimeType: string; fileName: string; paidAt: string }): Promise<{ fileId: string; webViewLink: string | null }>;
  uploadInvoiceReceipt?(input: { buffer: Buffer; mimeType: string; fileName: string; billingMonth: string }): Promise<{ fileId: string; webViewLink: string | null }>;
  deleteFile(fileId: string): Promise<void>;
  streamReceipt(fileId: string): Promise<{ stream: Readable; mimeType: string; name: string }>;
}

function createDriveService(): DriveService {
  const auth = new google.auth.OAuth2(config.GOOGLE_CLIENT_ID, config.GOOGLE_CLIENT_SECRET);
  auth.setCredentials({ refresh_token: config.GOOGLE_DRIVE_REFRESH_TOKEN, scope: DRIVE_SCOPE });
  const drive = google.drive({ version: 'v3', auth });
  const folderCache = new Map<string, string>();
  async function ensureFolder(name: string, parent: string): Promise<string> {
    const key = `${parent}/${name}`;
    const cached = folderCache.get(key);
    if (cached) return cached;
    const found = await drive.files.list({ q: `'${parent}' in parents and name = '${name}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`, fields: 'files(id)', pageSize: 1 });
    let id = found.data.files?.[0]?.id;
    if (!id) {
      const created = await drive.files.create({ requestBody: { name, mimeType: 'application/vnd.google-apps.folder', parents: [parent] }, fields: 'id' });
      id = created.data.id ?? undefined;
    }
    if (!id) throw new Error('Google Drive did not return a folder id');
    folderCache.set(key, id);
    return id;
  }
  return {
    async uploadReceipt({ buffer, mimeType, fileName, paidAt }) {
      const year = paidAt.slice(0, 4);
      const month = paidAt.slice(5, 7);
      const yearId = await ensureFolder(year, config.GOOGLE_DRIVE_FOLDER_ID);
      const monthId = await ensureFolder(month, yearId);
      const result = await drive.files.create({ requestBody: { name: fileName, parents: [monthId] }, media: { mimeType, body: Readable.from(buffer) }, fields: 'id,webViewLink' });
      if (!result.data.id) throw new Error('Google Drive did not return a file id');
      return { fileId: result.data.id, webViewLink: result.data.webViewLink ?? null };
    },
    async uploadInvoiceReceipt({ buffer, mimeType, fileName, billingMonth }) {
      const year = billingMonth.slice(0, 4);
      const invoicesRootId = await ensureFolder('Faturas', config.GOOGLE_DRIVE_FOLDER_ID);
      const yearId = await ensureFolder(year, invoicesRootId);
      const result = await drive.files.create({ requestBody: { name: fileName, parents: [yearId] }, media: { mimeType, body: Readable.from(buffer) }, fields: 'id,webViewLink' });
      if (!result.data.id) throw new Error('Google Drive did not return a file id');
      return { fileId: result.data.id, webViewLink: result.data.webViewLink ?? null };
    },
    async deleteFile(fileId) { await drive.files.delete({ fileId }); },
    async streamReceipt(fileId) {
      const [metadata, response] = await Promise.all([
        drive.files.get({ fileId, fields: 'name,mimeType' }),
        drive.files.get({ fileId, alt: 'media' }, { responseType: 'stream' }),
      ]);
      return { stream: response.data as Readable, mimeType: metadata.data.mimeType ?? 'application/octet-stream', name: metadata.data.name ?? 'receipt' };
    },
  };
}

export const driveService = createDriveService();
