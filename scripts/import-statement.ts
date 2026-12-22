#!/usr/bin/env node
/**
 * Safe historical bank statement importer for Ratify.
 *
 * Usage:
 *   npx tsx scripts/import-statement.ts --file <path> [--format csv|json|ofx]
 *     [--dry-run] [--commit] [--api-url <url>] [--token <jwt>]
 *
 * Dry-run is the default and never writes. Only an explicit --commit inserts
 * matched, non-duplicate rows (with source = 'bank_import', status = 'confirmed',
 * and a deterministic SHA-256 external_ref).
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';

const FALLBACK_UNIT_PRICE_CENTS = 681;
const PAGE_SIZE = 1000;

type StatementFormat = 'csv' | 'json' | 'ofx';
type RowStatus = 'credit' | 'ignored' | 'invalid';
type RowCategory = 'matched' | 'unmatched' | 'duplicate' | 'invalid' | 'ignored';

interface CliOptions {
  file: string | null;
  format: StatementFormat | null;
  commit: boolean;
  apiUrl: string | null;
  token: string | null;
  help: boolean;
}

interface ImportRow {
  rowIndex: number;
  dateRaw: string;
  paidAt: string | null;
  amountCents: number | null;
  senderRaw: string;
  normalizedSender: string;
  notes: string | null;
  sourceRef: string;
  status: RowStatus;
  reason: string | null;
}

interface RawMember {
  id?: unknown;
  display_name?: unknown;
  pix_aliases?: unknown;
}

interface RawPricing {
  effective_from?: unknown;
  monthly_share_cents?: unknown;
}

interface RawPaymentRef {
  external_ref?: unknown;
}

interface NormalizedMember {
  id: string;
  displayName: string;
  keys: string[];
}

interface PricingRow {
  effectiveFrom: string;
  monthlyShareCents: number;
}

interface SupabaseConfig {
  baseUrl: string;
  secretKey: string;
}

interface SupabaseData {
  config: SupabaseConfig;
  members: NormalizedMember[];
  pricing: PricingRow[];
  existingRefs: Set<string>;
}

interface EvaluatedRow {
  row: ImportRow;
  category: RowCategory;
  memberId: string | null;
  memberName: string | null;
  detail: string | null;
  externalRef: string | null;
  unitPriceCents: number | null;
  monthsCredited: number | null;
}

interface PendingPayment {
  member_id: string;
  paid_at: string;
  amount_cents: number;
  unit_price_cents: number;
  months_credited: number;
  external_ref: string;
  notes: string | null;
}

const DATE_ALIASES = [
  'data',
  'date',
  'dt',
  'data transacao',
  'data da transacao',
  'data lancamento',
  'data do lancamento',
  'data movimento',
  'data do movimento',
  'data pagamento',
  'data do pagamento',
  'data valor',
  'posted date',
  'transaction date',
];

const AMOUNT_ALIASES = [
  'valor',
  'amount',
  'value',
  'valor r',
  'valor em reais',
  'valor lancamento',
  'valor da transacao',
  'valor transacao',
  'valor bruto',
  'valor liquido',
  'valor recebido',
  'credito',
  'valor credito',
  'credit',
];

const DESCRIPTION_ALIASES = [
  'descricao',
  'description',
  'historico',
  'lancamento',
  'remetente',
  'sender',
  'pagador',
  'contraparte',
  'memo',
  'detalhes',
  'detalhe',
  'movimento',
  'observacao',
  'identificacao',
  'nome',
  'favorecido',
];

const TYPE_ALIASES = ['tipo', 'type', 'natureza', 'd c', 'dc', 'debito credito', 'entrada saida'];

function printHelp(): void {
  console.log(`Ratify historical bank statement importer

Usage:
  npx tsx scripts/import-statement.ts --file <path> [options]

Options:
  --file <path>       Statement file to import (required)
  --format <format>   csv | json | ofx (default: inferred from file extension)
  --dry-run           Preview only; never writes (default behavior)
  --commit            Insert matched, non-duplicate rows into Supabase/API
  --api-url <url>     With --commit, send items to the Ratify API instead of
                      direct Supabase writes. A base URL uses
                      POST /api/payments/import; a full endpoint URL is used as-is.
  --token <jwt>       Supabase Auth bearer token for --api-url (required with it)
  -h, --help          Show this help message

Environment (read from .env or process environment):
  SUPABASE_URL         Supabase project URL
  SUPABASE_SECRET_KEY  Server-side Supabase secret key used for REST access

Notes:
  - Without --commit, the script only prints a preview and never writes.
  - CSV/OFX negative or outgoing debit rows are ignored.
  - Sender text is normalized (lowercase, NFD accent removal, collapsed spaces)
    and matched against members.pix_aliases and members.display_name.
  - external_ref = sha256("paid_at|amount_cents|normalized_sender|fitid_or_row_index")
    where OFX uses FITID, JSON may supply external_ref, and CSV uses row index.
  - months_credited uses plan_pricing with effective_from <= paid_at, falling back
    to ${FALLBACK_UNIT_PRICE_CENTS} cents, rounded to 4 decimal places.`);
}

function parseArgs(argv: string[]): CliOptions {
  let file: string | null = null;
  let format: StatementFormat | null = null;
  let commit = false;
  let explicitDryRun = false;
  let apiUrl: string | null = null;
  let token: string | null = null;
  let help = false;

  const requireValue = (arg: string, index: number): { value: string; nextIndex: number } => {
    if (arg.includes('=')) {
      const value = arg.slice(arg.indexOf('=') + 1).trim();
      if (!value) throw new Error(`${arg.slice(0, arg.indexOf('='))} requires a value`);
      return { value, nextIndex: index };
    }
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) {
      throw new Error(`${arg} requires a value`);
    }
    return { value: value.trim(), nextIndex: index + 1 };
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (arg === '--commit') {
      commit = true;
      continue;
    }
    if (arg === '--dry-run') {
      explicitDryRun = true;
      continue;
    }
    if (arg === '--file' || arg.startsWith('--file=')) {
      const parsed = requireValue(arg, i);
      file = parsed.value;
      i = parsed.nextIndex;
      continue;
    }
    if (arg === '--format' || arg.startsWith('--format=')) {
      const parsed = requireValue(arg, i);
      const normalized = parsed.value.toLowerCase();
      if (normalized !== 'csv' && normalized !== 'json' && normalized !== 'ofx') {
        throw new Error(`Unsupported --format "${parsed.value}". Use csv, json, or ofx.`);
      }
      format = normalized;
      i = parsed.nextIndex;
      continue;
    }
    if (arg === '--api-url' || arg.startsWith('--api-url=')) {
      const parsed = requireValue(arg, i);
      apiUrl = parsed.value;
      i = parsed.nextIndex;
      continue;
    }
    if (arg === '--token' || arg.startsWith('--token=')) {
      const parsed = requireValue(arg, i);
      token = parsed.value;
      i = parsed.nextIndex;
      continue;
    }
    if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    }
    throw new Error(`Unexpected argument: ${arg}`);
  }

  if (commit && explicitDryRun) {
    throw new Error('--commit and --dry-run cannot be used together');
  }
  if ((apiUrl && !token) || (token && !apiUrl)) {
    throw new Error('--api-url and --token must be provided together');
  }

  return { file, format, commit, apiUrl, token, help };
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

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeHeader(value: string): string {
  return normalizeText(value)
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseStatementDate(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;

  let year = 0;
  let month = 0;
  let day = 0;

  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(value);
  if (match) {
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
  } else {
    match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(value);
    if (match) {
      day = Number(match[1]);
      month = Number(match[2]);
      year = Number(match[3]);
      if (year < 100) year += 2000;
    } else {
      match = /^(\d{4})(\d{2})(\d{2})/.exec(value);
      if (match) {
        year = Number(match[1]);
        month = Number(match[2]);
        day = Number(match[3]);
      }
    }
  }

  if (!year || !month || !day) return null;
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseAmountToCents(raw: string): number | null {
  let value = raw.trim();
  if (!value) return null;

  let negative = false;
  if (/^\(.*\)$/.test(value)) {
    negative = true;
    value = value.slice(1, -1).trim();
  }

  value = value
    .replace(/R\$/gi, '')
    .replace(/\u00a0/g, '')
    .replace(/\s+/g, '');

  if (!value) return null;

  if (/[CD]$/i.test(value)) {
    if (/D$/i.test(value)) negative = true;
    value = value.slice(0, -1);
  }
  if (/^[-−–]/.test(value)) {
    negative = true;
    value = value.slice(1);
  } else if (/^\+/.test(value)) {
    value = value.slice(1);
  }

  if (!/^[0-9.,]+$/.test(value)) return null;

  const lastComma = value.lastIndexOf(',');
  const lastDot = value.lastIndexOf('.');

  if (lastComma >= 0 && lastDot >= 0) {
    if (lastComma > lastDot) {
      value = value.replace(/\./g, '').replace(',', '.');
    } else {
      value = value.replace(/,/g, '');
    }
  } else if (lastComma >= 0) {
    const parts = value.split(',');
    if (parts.length > 2) {
      const tail = parts[parts.length - 1];
      value =
        tail.length <= 2
          ? `${parts.slice(0, -1).join('')}.${tail}`
          : value.replace(/,/g, '');
    } else {
      value = value.replace(',', '.');
    }
  } else if (lastDot >= 0) {
    const parts = value.split('.');
    if (parts.length > 2) {
      const tail = parts[parts.length - 1];
      value =
        tail.length <= 2
          ? `${parts.slice(0, -1).join('')}.${tail}`
          : value.replace(/\./g, '');
    }
  }

  if (!/^\d+(\.\d+)?$/.test(value)) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;

  let cents = Math.round(parsed * 100);
  if (!Number.isSafeInteger(cents)) return null;
  if (negative) cents = -cents;
  return cents;
}

function isOutgoingType(raw: string | null): boolean {
  if (!raw) return false;
  const normalized = normalizeText(raw);
  return (
    normalized === 'd' ||
    normalized === 'debit' ||
    normalized === 'out' ||
    normalized === 'debito' ||
    normalized === 'saida' ||
    normalized.includes('debito') ||
    normalized.includes('saida')
  );
}

function createRow(input: {
  rowIndex: number;
  dateRaw: string;
  amountCents: number | null;
  amountIssue?: string | null;
  senderRaw: string;
  notes: string | null;
  sourceRef: string;
  forceOutgoing?: boolean;
}): ImportRow {
  const paidAt = parseStatementDate(input.dateRaw);
  const senderRaw = input.senderRaw.trim();
  const normalizedSender = normalizeText(senderRaw);
  const amountCents = input.amountCents;

  let status: RowStatus = 'credit';
  let reason: string | null = null;

  if (!paidAt) {
    status = 'invalid';
    reason = input.dateRaw.trim()
      ? `invalid date "${input.dateRaw.trim()}"`
      : 'missing date';
  } else if (amountCents === null) {
    status = 'invalid';
    reason = input.amountIssue || 'invalid amount';
  } else if (input.forceOutgoing || amountCents < 0) {
    status = 'ignored';
    reason = 'outgoing debit';
  } else if (amountCents === 0) {
    status = 'invalid';
    reason = 'zero amount';
  } else if (!normalizedSender) {
    status = 'invalid';
    reason = 'missing sender';
  }

  const cleanNotes = input.notes?.trim();
  return {
    rowIndex: input.rowIndex,
    dateRaw: input.dateRaw,
    paidAt,
    amountCents,
    senderRaw,
    normalizedSender,
    notes: cleanNotes ? cleanNotes : null,
    sourceRef: input.sourceRef,
    status,
    reason,
  };
}

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/).find((line) => line.trim() !== '') ?? '';
  const counts = new Map<string, number>([
    [',', 0],
    [';', 0],
    ['\t', 0],
  ]);
  let inQuotes = false;

  for (const char of firstLine) {
    if (char === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && counts.has(char)) {
      counts.set(char, (counts.get(char) ?? 0) + 1);
    }
  }

  let bestDelimiter = ',';
  let bestCount = 0;
  for (const [delimiter, count] of counts) {
    if (count > bestCount) {
      bestDelimiter = delimiter;
      bestCount = count;
    }
  }
  return bestDelimiter;
}

function parseDelimited(input: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let index = 0;

  while (index < input.length) {
    const char = input[index];
    if (inQuotes) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index += 2;
          continue;
        }
        inQuotes = false;
        index += 1;
        continue;
      }
      field += char;
      index += 1;
      continue;
    }

    if (char === '"' && field === '') {
      inQuotes = true;
      index += 1;
      continue;
    }
    if (char === delimiter) {
      row.push(field);
      field = '';
      index += 1;
      continue;
    }
    if (char === '\r' || char === '\n') {
      if (char === '\r' && input[index + 1] === '\n') index += 1;
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      index += 1;
      continue;
    }

    field += char;
    index += 1;
  }

  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  }
  return rows;
}

function findColumn(headers: string[], aliases: string[]): number {
  for (const alias of aliases) {
    const index = headers.indexOf(alias);
    if (index >= 0) return index;
  }
  for (const alias of aliases) {
    if (alias.length < 3) continue;
    const index = headers.findIndex((header) => header.includes(alias));
    if (index >= 0) return index;
  }
  return -1;
}

function parseCsvRows(text: string): ImportRow[] {
  const content = text.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(content);
  const rows = parseDelimited(content, delimiter);
  if (rows.length === 0) {
    throw new Error('CSV file is empty');
  }

  let headerIndex = 0;
  for (let i = 0; i < Math.min(rows.length, 8); i += 1) {
    const candidate = rows[i].map(normalizeHeader);
    if (
      findColumn(candidate, DATE_ALIASES) >= 0 &&
      findColumn(candidate, AMOUNT_ALIASES) >= 0 &&
      findColumn(candidate, DESCRIPTION_ALIASES) >= 0
    ) {
      headerIndex = i;
      break;
    }
  }

  const headers = rows[headerIndex].map(normalizeHeader);
  const dateColumn = findColumn(headers, DATE_ALIASES);
  const amountColumn = findColumn(headers, AMOUNT_ALIASES);
  const descriptionColumn = findColumn(headers, DESCRIPTION_ALIASES);
  const typeColumn = findColumn(headers, TYPE_ALIASES);

  if (dateColumn < 0 || amountColumn < 0 || descriptionColumn < 0) {
    throw new Error(
      'CSV header must include date, amount, and description/sender columns ' +
        '(for example: Data;Descrição;Valor or Date,Description,Amount)',
    );
  }

  const result: ImportRow[] = [];
  const dataRows = rows.slice(headerIndex + 1);
  dataRows.forEach((cells, zeroBasedIndex) => {
    const dateRaw = (cells[dateColumn] ?? '').trim();
    const amountRaw = (cells[amountColumn] ?? '').trim();
    const senderRaw = (cells[descriptionColumn] ?? '').trim();
    const typeRaw = typeColumn >= 0 ? (cells[typeColumn] ?? '') : null;

    if (!dateRaw && !amountRaw && !senderRaw) return;

    const amountCents = amountRaw ? parseAmountToCents(amountRaw) : null;
    const amountIssue = !amountRaw
      ? 'missing amount'
      : amountCents === null
        ? `invalid amount "${amountRaw}"`
        : null;

    const rowIndex = zeroBasedIndex + 1;
    result.push(
      createRow({
        rowIndex,
        dateRaw,
        amountCents,
        amountIssue,
        senderRaw,
        notes: null,
        sourceRef: String(rowIndex),
        forceOutgoing: isOutgoingType(typeRaw),
      }),
    );
  });

  return result;
}

function parseJsonRows(text: string): ImportRow[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid JSON file: ${message}`);
  }

  if (!Array.isArray(parsed)) {
    throw new Error('JSON file must contain an array of statement items');
  }

  return parsed.map((entry, index) => {
    const rowIndex = index + 1;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`JSON item at index ${index} must be an object`);
    }
    const record = entry as Record<string, unknown>;

    const dateRaw = typeof record.paid_at === 'string' ? record.paid_at : '';
    const senderRaw = typeof record.sender === 'string' ? record.sender : '';
    const notes = typeof record.notes === 'string' ? record.notes : null;

    let amountCents: number | null = null;
    let amountIssue: string | null = null;
    if (typeof record.amount_cents === 'number' && Number.isInteger(record.amount_cents)) {
      amountCents = record.amount_cents;
    } else if (record.amount_cents === undefined || record.amount_cents === null) {
      amountIssue = 'missing amount_cents';
    } else if (typeof record.amount_cents === 'number' && Number.isFinite(record.amount_cents)) {
      amountIssue = 'amount_cents must be an integer';
    } else {
      amountIssue = 'amount_cents must be an integer';
    }

    let sourceRef = String(rowIndex);
    if (typeof record.external_ref === 'string' && record.external_ref.trim()) {
      sourceRef = record.external_ref.trim();
    } else if (
      typeof record.external_ref === 'number' &&
      Number.isFinite(record.external_ref)
    ) {
      sourceRef = String(record.external_ref);
    }

    return createRow({
      rowIndex,
      dateRaw,
      amountCents,
      amountIssue,
      senderRaw,
      notes,
      sourceRef,
    });
  });
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10)),
    )
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&amp;/gi, '&');
}

function extractOfxTag(block: string, tag: string): string | null {
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)`, 'i').exec(block);
  if (!match) return null;
  const value = decodeXmlEntities(match[1]).trim();
  return value || null;
}

function parseOfxRows(text: string): ImportRow[] {
  const content = text.replace(/^\uFEFF/, '');
  const blocks: string[] = [];
  const blockRegex = /<STMTTRN\b[^>]*>([\s\S]*?)<\/STMTTRN>/gi;
  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(content)) !== null) {
    blocks.push(match[1]);
  }

  return blocks.map((block, index) => {
    const rowIndex = index + 1;
    const dateRaw = extractOfxTag(block, 'DTPOSTED') ?? '';
    const amountRaw = extractOfxTag(block, 'TRNAMT');
    const fitid = extractOfxTag(block, 'FITID');
    const name = extractOfxTag(block, 'NAME');
    const memo = extractOfxTag(block, 'MEMO');

    const senderRaw = name || memo || '';
    const notes =
      name && memo && normalizeText(name) !== normalizeText(memo) ? memo : null;

    const amountCents = amountRaw ? parseAmountToCents(amountRaw) : null;
    const amountIssue = !amountRaw
      ? 'missing TRNAMT'
      : amountCents === null
        ? `invalid TRNAMT "${amountRaw}"`
        : null;

    return createRow({
      rowIndex,
      dateRaw,
      amountCents,
      amountIssue,
      senderRaw,
      notes,
      sourceRef: fitid || String(rowIndex),
    });
  });
}

function parseStatementRows(format: StatementFormat, text: string): ImportRow[] {
  if (format === 'csv') return parseCsvRows(text);
  if (format === 'json') return parseJsonRows(text);
  return parseOfxRows(text);
}

function resolveFormat(file: string, explicitFormat: StatementFormat | null): StatementFormat {
  if (explicitFormat) return explicitFormat;
  const extension = extname(file).toLowerCase();
  if (extension === '.csv') return 'csv';
  if (extension === '.json') return 'json';
  if (extension === '.ofx' || extension === '.qfx') return 'ofx';
  throw new Error(`Cannot infer format from "${file}". Pass --format csv|json|ofx.`);
}

function createSupabaseConfig(): SupabaseConfig {
  const url = process.env.SUPABASE_URL?.trim();
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !secretKey) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_SECRET_KEY must be set in the environment or .env file',
    );
  }
  try {
    new URL(url);
  } catch {
    throw new Error(`Invalid SUPABASE_URL: ${url}`);
  }
  return {
    baseUrl: url.replace(/\/+$/, ''),
    secretKey,
  };
}

async function fetchSupabaseRows<T>(
  config: SupabaseConfig,
  pathAndQuery: string,
): Promise<T[]> {
  const rows: T[] = [];
  const separator = pathAndQuery.includes('?') ? '&' : '?';

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const url =
      `${config.baseUrl}/rest/v1/${pathAndQuery}${separator}` +
      `limit=${PAGE_SIZE}&offset=${offset}`;
    const response = await fetch(url, {
      headers: {
        apikey: config.secretKey,
        Authorization: `Bearer ${config.secretKey}`,
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      const resource = pathAndQuery.split('?')[0];
      throw new Error(
        `Supabase request failed (${response.status}) for ${resource}: ${body.trim().slice(0, 800)}`,
      );
    }

    const data: unknown = await response.json();
    if (!Array.isArray(data)) {
      throw new Error(`Supabase returned a non-array response for ${pathAndQuery}`);
    }
    rows.push(...(data as T[]));
    if (data.length < PAGE_SIZE) break;
    if (offset > 1_000_000) {
      throw new Error('Supabase pagination safety limit reached');
    }
  }

  return rows;
}

function normalizeMembers(rawMembers: RawMember[]): NormalizedMember[] {
  const members: NormalizedMember[] = [];

  for (const raw of rawMembers) {
    if (typeof raw.id !== 'string' || !raw.id) continue;
    const displayName =
      typeof raw.display_name === 'string' ? raw.display_name.trim() : '';
    const rawAliases = Array.isArray(raw.pix_aliases) ? raw.pix_aliases : [];
    const aliases = rawAliases
      .filter((alias): alias is string => typeof alias === 'string')
      .map((alias) => alias.trim())
      .filter(Boolean);

    const keys = new Set<string>();
    const normalizedName = normalizeText(displayName);
    if (normalizedName) keys.add(normalizedName);
    for (const alias of aliases) {
      const normalizedAlias = normalizeText(alias);
      if (normalizedAlias) keys.add(normalizedAlias);
    }

    if (keys.size === 0) continue;
    members.push({
      id: raw.id,
      displayName: displayName || raw.id,
      keys: [...keys],
    });
  }

  return members;
}

function normalizePricing(rawPricing: RawPricing[]): PricingRow[] {
  const pricing: PricingRow[] = [];

  for (const raw of rawPricing) {
    if (typeof raw.effective_from !== 'string' || !raw.effective_from.trim()) continue;
    const cents = Number(raw.monthly_share_cents);
    if (!Number.isInteger(cents) || cents <= 0) continue;

    pricing.push({
      effectiveFrom: raw.effective_from.trim().slice(0, 10),
      monthlyShareCents: cents,
    });
  }

  pricing.sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  return pricing;
}

async function loadSupabaseData(): Promise<SupabaseData> {
  const config = createSupabaseConfig();
  const [rawMembers, rawPricing, rawPayments] = await Promise.all([
    fetchSupabaseRows<RawMember>(
      config,
      'members?select=id,display_name,pix_aliases',
    ),
    fetchSupabaseRows<RawPricing>(
      config,
      'plan_pricing?select=effective_from,monthly_share_cents&order=effective_from.asc',
    ),
    fetchSupabaseRows<RawPaymentRef>(
      config,
      'payments?select=external_ref&external_ref=not.is.null',
    ),
  ]);

  const existingRefs = new Set<string>();
  for (const payment of rawPayments) {
    if (typeof payment.external_ref === 'string' && payment.external_ref) {
      existingRefs.add(payment.external_ref);
    }
  }

  return {
    config,
    members: normalizeMembers(rawMembers),
    pricing: normalizePricing(rawPricing),
    existingRefs,
  };
}

function resolveUnitPrice(paidAt: string, pricing: PricingRow[]): number {
  let unitPriceCents = FALLBACK_UNIT_PRICE_CENTS;
  for (const row of pricing) {
    if (row.effectiveFrom <= paidAt) {
      unitPriceCents = row.monthlyShareCents;
    } else {
      break;
    }
  }
  return unitPriceCents;
}

/**
 * Same decimal-safe rule as @ratify/shared calculateMonthsCredited:
 * ROUND(amount_cents / unit_price_cents, 4).
 */
function calculateMonthsCredited(amountCents: number, unitPriceCents: number): number {
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    throw new Error('amountCents must be a positive integer');
  }
  if (!Number.isInteger(unitPriceCents) || unitPriceCents <= 0) {
    throw new Error('unitPriceCents must be a positive integer');
  }
  return Math.round((amountCents / unitPriceCents) * 10000) / 10000;
}

function computeExternalRef(
  paidAt: string,
  amountCents: number,
  normalizedSender: string,
  sourceRef: string,
): string {
  return createHash('sha256')
    .update(`${paidAt}|${amountCents}|${normalizedSender}|${sourceRef}`)
    .digest('hex');
}

function buildExactIndex(members: NormalizedMember[]): Map<string, NormalizedMember[]> {
  const index = new Map<string, NormalizedMember[]>();
  for (const member of members) {
    for (const key of member.keys) {
      const existing = index.get(key);
      if (existing) {
        if (!existing.some((item) => item.id === member.id)) existing.push(member);
      } else {
        index.set(key, [member]);
      }
    }
  }
  return index;
}

function containsWholePhrase(haystack: string, needle: string): boolean {
  let fromIndex = 0;
  while (fromIndex <= haystack.length - needle.length) {
    const foundAt = haystack.indexOf(needle, fromIndex);
    if (foundAt < 0) return false;
    const before = foundAt === 0 || !/[a-z0-9]/.test(haystack[foundAt - 1]);
    const afterIndex = foundAt + needle.length;
    const after =
      afterIndex === haystack.length || !/[a-z0-9]/.test(haystack[afterIndex]);
    if (before && after) return true;
    fromIndex = foundAt + 1;
  }
  return false;
}

function matchMember(
  normalizedSender: string,
  members: NormalizedMember[],
  exactIndex: Map<string, NormalizedMember[]>,
): { member: NormalizedMember | null; ambiguous: NormalizedMember[] } {
  if (!normalizedSender) return { member: null, ambiguous: [] };

  const exact = exactIndex.get(normalizedSender) ?? [];
  if (exact.length === 1) return { member: exact[0], ambiguous: [] };
  if (exact.length > 1) return { member: null, ambiguous: exact };

  const contained = members.filter((member) =>
    member.keys.some((key) => key.length >= 4 && containsWholePhrase(normalizedSender, key)),
  );
  if (contained.length === 1) return { member: contained[0], ambiguous: [] };
  if (contained.length > 1) return { member: null, ambiguous: contained };

  return { member: null, ambiguous: [] };
}

function roundMonths(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function evaluateRows(rows: ImportRow[], data: SupabaseData): EvaluatedRow[] {
  const exactIndex = buildExactIndex(data.members);
  const seenRefs = new Set<string>();
  const results: EvaluatedRow[] = [];

  for (const row of rows) {
    if (row.status === 'ignored') {
      results.push({
        row,
        category: 'ignored',
        memberId: null,
        memberName: null,
        detail: row.reason,
        externalRef: null,
        unitPriceCents: null,
        monthsCredited: null,
      });
      continue;
    }

    if (row.status === 'invalid' || !row.paidAt || row.amountCents === null) {
      results.push({
        row,
        category: 'invalid',
        memberId: null,
        memberName: null,
        detail: row.reason || 'invalid row',
        externalRef: null,
        unitPriceCents: null,
        monthsCredited: null,
      });
      continue;
    }

    const externalRef = computeExternalRef(
      row.paidAt,
      row.amountCents,
      row.normalizedSender,
      row.sourceRef,
    );
    const duplicateInDatabase = data.existingRefs.has(externalRef);
    const duplicateInFile = seenRefs.has(externalRef);
    if (!duplicateInDatabase && !duplicateInFile) {
      seenRefs.add(externalRef);
    }

    const match = matchMember(row.normalizedSender, data.members, exactIndex);
    const matchedMember = match.member;

    let ambiguousDetail: string | null = null;
    if (!matchedMember && match.ambiguous.length > 0) {
      ambiguousDetail =
        `ambiguous sender: ${match.ambiguous.map((member) => member.displayName).join(' / ')}`;
    }

    if (duplicateInDatabase || duplicateInFile) {
      results.push({
        row,
        category: 'duplicate',
        memberId: matchedMember?.id ?? null,
        memberName: matchedMember?.displayName ?? null,
        detail: duplicateInDatabase ? 'external_ref already in database' : 'duplicate in this file',
        externalRef,
        unitPriceCents: null,
        monthsCredited: null,
      });
      continue;
    }

    if (!matchedMember) {
      results.push({
        row,
        category: 'unmatched',
        memberId: null,
        memberName: null,
        detail: ambiguousDetail || 'no matching member',
        externalRef,
        unitPriceCents: null,
        monthsCredited: null,
      });
      continue;
    }

    const unitPriceCents = resolveUnitPrice(row.paidAt, data.pricing);
    const monthsCredited = calculateMonthsCredited(row.amountCents, unitPriceCents);
    results.push({
      row,
      category: 'matched',
      memberId: matchedMember.id,
      memberName: matchedMember.displayName,
      detail: null,
      externalRef,
      unitPriceCents,
      monthsCredited,
    });
  }

  return results;
}

function formatBrl(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(cents);
  const reais = Math.floor(absolute / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const centavos = String(absolute % 100).padStart(2, '0');
  return `${sign}R$ ${reais},${centavos}`;
}

function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, Math.max(1, maxLength - 1))}…`;
}

function formatTable(headers: string[], rows: string[][]): string {
  const widths = headers.map((header, columnIndex) =>
    Math.max(
      header.length,
      ...rows.map((row) => (row[columnIndex] ?? '').length),
    ),
  );
  const formatLine = (cells: string[]): string =>
    cells
      .map((cell, columnIndex) => cell.padEnd(widths[columnIndex]))
      .join('  ')
      .trimEnd();

  const lines = [
    formatLine(headers),
    formatLine(widths.map((width) => '-'.repeat(width))),
    ...rows.map(formatLine),
  ];
  return lines.join('\n');
}

function printReport(params: {
  format: StatementFormat;
  commit: boolean;
  evaluated: EvaluatedRow[];
}): void {
  const { format, commit, evaluated } = params;
  const matched = evaluated.filter((item) => item.category === 'matched');
  const unmatched = evaluated.filter((item) => item.category === 'unmatched');
  const duplicates = evaluated.filter((item) => item.category === 'duplicate');
  const invalid = evaluated.filter((item) => item.category === 'invalid');
  const ignored = evaluated.filter((item) => item.category === 'ignored');

  const visibleRows = evaluated
    .filter((item) => item.category !== 'ignored')
    .map((item) => {
      const amount =
        item.row.amountCents === null ? '?' : formatBrl(item.row.amountCents);
      let memberOrReason = '-';
      if (item.category === 'matched' || item.category === 'duplicate') {
        memberOrReason = item.memberName || item.detail || '-';
      } else {
        memberOrReason = item.detail || item.memberName || '-';
      }
      const months =
        item.monthsCredited === null ? '-' : item.monthsCredited.toFixed(4);
      let statusLabel: string;
      switch (item.category) {
        case 'matched':
          statusLabel = 'MATCHED';
          break;
        case 'unmatched':
          statusLabel = 'REVIEW';
          break;
        case 'duplicate':
          statusLabel = 'DUPLICATE (skipped)';
          break;
        default:
          statusLabel = 'INVALID';
          break;
      }
      return [
        String(item.row.rowIndex),
        item.row.paidAt || item.row.dateRaw || '-',
        amount,
        truncate(item.row.senderRaw || '-', 38),
        truncate(memberOrReason, 36),
        months,
        statusLabel,
      ];
    });

  console.log(`Statement format: ${format}`);
  console.log(`Mode: ${commit ? 'COMMIT (writes enabled)' : 'DRY-RUN (no writes)'}`);
  console.log('');

  if (visibleRows.length > 0) {
    console.log(
      formatTable(
        ['#', 'Date', 'Amount', 'Sender', 'Member / review reason', 'Months', 'Status'],
        visibleRows,
      ),
    );
  } else {
    console.log('No non-ignored rows were found in the statement.');
  }

  const totalMonths = roundMonths(
    matched.reduce((sum, item) => sum + (item.monthsCredited ?? 0), 0),
  );
  const totalCents = matched.reduce(
    (sum, item) => sum + (item.row.amountCents ?? 0),
    0,
  );

  console.log('');
  console.log(`Parsed rows: ${evaluated.length}`);
  console.log(`Matched ready: ${matched.length}`);
  console.log(`Unmatched flagged for review: ${unmatched.length}`);
  console.log(`Duplicates skipped: ${duplicates.length}`);
  console.log(`Invalid rows: ${invalid.length}`);
  console.log(`Outgoing/non-credit ignored: ${ignored.length}`);
  console.log(
    `Total credits: ${totalMonths.toFixed(4)} months from ${matched.length} matched row(s) (${formatBrl(totalCents)})`,
  );
}

async function commitViaSupabase(
  config: SupabaseConfig,
  pending: PendingPayment[],
): Promise<void> {
  const payload = pending.map((payment) => ({
    member_id: payment.member_id,
    paid_at: payment.paid_at,
    amount_cents: payment.amount_cents,
    unit_price_cents: payment.unit_price_cents,
    months_credited: payment.months_credited,
    status: 'confirmed',
    source: 'bank_import',
    external_ref: payment.external_ref,
    notes: payment.notes,
  }));

  const response = await fetch(`${config.baseUrl}/rest/v1/payments`, {
    method: 'POST',
    headers: {
      apikey: config.secretKey,
      Authorization: `Bearer ${config.secretKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(payload),
  });

  const bodyText = await response.text();
  if (!response.ok) {
    throw new Error(
      `Supabase insert failed (${response.status}): ${bodyText.trim().slice(0, 800)}`,
    );
  }

  console.log(
    `Inserted ${payload.length} payment(s) into Supabase with source='bank_import' and status='confirmed'.`,
  );
}

async function commitViaApi(
  pending: PendingPayment[],
  apiUrl: string,
  token: string,
): Promise<void> {
  const trimmed = apiUrl.trim().replace(/\/+$/, '');
  let endpoint = trimmed;
  try {
    const parsed = new URL(trimmed);
    const path = parsed.pathname.replace(/\/+$/, '');
    if (!path) {
      endpoint = `${trimmed}/api/payments/import`;
    } else if (path === '/api') {
      endpoint = `${trimmed}/payments/import`;
    }
  } catch {
    throw new Error(`Invalid --api-url: ${apiUrl}`);
  }

  const items = pending.map((payment) => ({
    member_id: payment.member_id,
    paid_at: payment.paid_at,
    amount_cents: payment.amount_cents,
    external_ref: payment.external_ref,
    ...(payment.notes ? { notes: payment.notes } : {}),
  }));

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ items, dry_run: false }),
  });

  const bodyText = await response.text();
  if (!response.ok) {
    throw new Error(
      `API import failed (${response.status}): ${bodyText.trim().slice(0, 800)}`,
    );
  }

  let result: { inserted?: unknown; skipped?: unknown; dry_run?: unknown } | null = null;
  try {
    result = JSON.parse(bodyText) as {
      inserted?: unknown;
      skipped?: unknown;
      dry_run?: unknown;
    };
  } catch {
    // A non-JSON success response is still reported below.
  }

  if (result && typeof result === 'object') {
    console.log(
      `API import result: inserted=${String(result.inserted ?? 'unknown')}, ` +
        `skipped=${String(result.skipped ?? 'unknown')}, ` +
        `dry_run=${String(result.dry_run ?? false)}`,
    );
  } else {
    console.log(`API import succeeded (${response.status})`);
  }
  console.log(`Submitted ${items.length} matched payment(s) to ${endpoint}.`);
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }
  if (!options.file) {
    throw new Error('--file <path> is required. Run with --help for usage.');
  }

  loadDotEnv();

  const format = resolveFormat(options.file, options.format);
  const content = await readFile(resolve(options.file), 'utf8');
  const rows = parseStatementRows(format, content);
  const data = await loadSupabaseData();
  const evaluated = evaluateRows(rows, data);

  printReport({ format, commit: options.commit, evaluated });

  if (!options.commit) {
    console.log('');
    console.log('Dry run only: no payments were written. Pass --commit to insert matched rows.');
    return;
  }

  const matched = evaluated.filter(
    (item): item is EvaluatedRow & {
      memberId: string;
      row: ImportRow & { paidAt: string; amountCents: number };
      externalRef: string;
      unitPriceCents: number;
      monthsCredited: number;
    } =>
      item.category === 'matched' &&
      item.memberId !== null &&
      item.externalRef !== null &&
      item.unitPriceCents !== null &&
      item.monthsCredited !== null &&
      item.row.paidAt !== null &&
      item.row.amountCents !== null,
  );

  if (matched.length === 0) {
    console.log('');
    console.log('No matched rows to insert; nothing was written.');
    return;
  }

  const pending: PendingPayment[] = matched.map((item) => ({
    member_id: item.memberId,
    paid_at: item.row.paidAt,
    amount_cents: item.row.amountCents,
    unit_price_cents: item.unitPriceCents,
    months_credited: item.monthsCredited,
    external_ref: item.externalRef,
    notes: item.row.notes,
  }));

  console.log('');
  if (options.apiUrl && options.token) {
    await commitViaApi(pending, options.apiUrl, options.token);
  } else {
    await commitViaSupabase(data.config, pending);
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Error: ${message}`);
  process.exitCode = 1;
});
