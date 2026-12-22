import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Play,
  Upload,
} from 'lucide-react';
import { formatCurrencyBrl } from '@ratify/shared';
import type {
  ImportStatementItem,
  ImportStatementResponse,
  Member,
} from '@ratify/shared';
import { importStatement } from '../../lib/api';
import { formatDateBr, parseBrlToCents } from '../../lib/format';

interface ParsedCsvRow {
  rowIndex: number;
  paidAt: string;
  amountCents: number;
  sender: string;
  notes: string;
  memberId: string;
  externalRef: string;
  autoMatched: boolean;
}

interface AdminStatementImportProps {
  members: Member[];
  onImported: () => void;
}

function normalizeForMatch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizeDateInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const brMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (brMatch) {
    return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
  }
  return null;
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if ((ch === ',' || ch === ';') && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function matchSenderToMember(sender: string, members: Member[]): Member | null {
  const needle = normalizeForMatch(sender);
  if (!needle) return null;

  for (const member of members) {
    for (const alias of member.pix_aliases ?? []) {
      const cleanAlias = normalizeForMatch(alias);
      if (
        cleanAlias &&
        (needle === cleanAlias ||
          needle.includes(cleanAlias) ||
          cleanAlias.includes(needle))
      ) {
        return member;
      }
    }
  }

  for (const member of members) {
    const cleanName = normalizeForMatch(member.display_name);
    if (cleanName && (needle.includes(cleanName) || cleanName.includes(needle))) {
      return member;
    }
  }

  return null;
}

function buildExternalRef(
  paidAt: string,
  amountCents: number,
  sender: string,
  index: number,
): string {
  const cleanSender = normalizeForMatch(sender)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return `csv-${paidAt}-${amountCents}-${cleanSender || 'pix'}-${index + 1}`;
}

export function AdminStatementImport({
  members,
  onImported,
}: AdminStatementImportProps) {
  const [csvText, setCsvText] = useState('');
  const [rows, setRows] = useState<ParsedCsvRow[]>([]);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [preview, setPreview] = useState<ImportStatementResponse | null>(null);
  const [running, setRunning] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [doneBanner, setDoneBanner] = useState<string | null>(null);

  function parseCsv(content: string) {
    setApiError(null);
    setPreview(null);
    setDoneBanner(null);

    const lines = content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      setRows([]);
      setParseErrors(['Cole ou envie um CSV com colunas date,amount,sender,notes.']);
      return;
    }

    const firstCols = splitCsvLine(lines[0]).map((c) => c.toLowerCase());
    const hasHeader =
      firstCols[0]?.includes('date') ||
      firstCols[0]?.includes('data') ||
      firstCols[1]?.includes('amount') ||
      firstCols[1]?.includes('valor');

    const dataLines = hasHeader ? lines.slice(1) : lines;
    const parsed: ParsedCsvRow[] = [];
    const errors: string[] = [];

    dataLines.forEach((line, idx) => {
      const cols = splitCsvLine(line);
      const [rawDate = '', rawAmount = '', sender = '', notes = ''] = cols;
      const paidAt = normalizeDateInput(rawDate);
      const amountCents = parseBrlToCents(rawAmount);

      if (!paidAt || !amountCents) {
        errors.push(
          `Linha ${idx + (hasHeader ? 2 : 1)}: data ("${rawDate}") ou valor ("${rawAmount}") inválido.`,
        );
        return;
      }

      const matched = matchSenderToMember(sender, members);
      parsed.push({
        rowIndex: idx,
        paidAt,
        amountCents,
        sender,
        notes,
        memberId: matched?.id ?? '',
        externalRef: buildExternalRef(paidAt, amountCents, sender, idx),
        autoMatched: Boolean(matched),
      });
    });

    setRows(parsed);
    setParseErrors(errors);
  }

  function handleFileUpload(file: File | null) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setCsvText(text);
      parseCsv(text);
    };
    reader.readAsText(file, 'utf-8');
  }

  function handleMemberOverride(rowIndex: number, memberId: string) {
    setPreview(null);
    setRows((prev) =>
      prev.map((row) =>
        row.rowIndex === rowIndex
          ? { ...row, memberId, autoMatched: false }
          : row,
      ),
    );
  }

  const readyItems: ImportStatementItem[] = useMemo(
    () =>
      rows
        .filter((row) => Boolean(row.memberId))
        .map((row) => ({
          member_id: row.memberId,
          paid_at: row.paidAt,
          amount_cents: row.amountCents,
          external_ref: row.externalRef,
          notes: row.notes || `Extrato: ${row.sender}`,
        })),
    [rows],
  );

  const unmatchedCount = rows.length - readyItems.length;

  async function runImport(dryRun: boolean) {
    if (readyItems.length === 0) return;
    setRunning(true);
    setApiError(null);
    setDoneBanner(null);

    try {
      const response = await importStatement({
        items: readyItems,
        dry_run: dryRun,
      });

      if (dryRun) {
        setPreview(response);
      } else {
        setPreview(null);
        setDoneBanner(
          `Importação concluída: ${response.inserted} inserido(s), ${response.skipped} duplicado(s) ignorado(s).`,
        );
        onImported();
      }
    } catch (err: unknown) {
      setApiError(
        err instanceof Error
          ? err.message
          : 'Não foi possível processar a importação.',
      );
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-line bg-canvas/55 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-ink">
              Colar ou enviar CSV do extrato
            </h3>
            <p className="text-xs text-ink-muted">
              Formato esperado:{' '}
              <code className="tabular-nums-mono rounded bg-surface px-1.5 py-0.5 text-[11px] text-ink">
                date,amount,sender,notes
              </code>{' '}
              (aceita YYYY-MM-DD ou DD/MM/AAAA).
            </p>
          </div>

          <label className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:border-cobalt hover:text-cobalt cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            <span>Carregar arquivo .csv</span>
            <input
              type="file"
              accept=".csv,text/csv,text/plain"
              className="sr-only"
              onChange={(e) => handleFileUpload(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>

        <textarea
          rows={5}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          placeholder={'date,amount,sender,notes\n2026-11-10,20.43,JOAO SILVA,PIX trimestral'}
          className="tabular-nums-mono mt-3 w-full rounded-xl border border-line bg-surface p-3 text-xs text-ink focus:border-cobalt focus:outline-none"
        />

        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={() => parseCsv(csvText)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-xs font-bold text-white hover:bg-pass-elevated cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Analisar linhas</span>
          </button>
        </div>
      </div>

      {parseErrors.length > 0 ? (
        <div className="rounded-2xl border border-overdue/30 bg-overdue/8 p-3.5 text-xs text-overdue">
          <p className="font-bold">Linhas ignoradas por erro de formato:</p>
          <ul className="mt-1 list-disc pl-4 space-y-0.5">
            {parseErrors.map((msg) => (
              <li key={msg}>{msg}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {apiError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-overdue/30 bg-overdue/8 p-3.5 text-xs font-medium text-overdue"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{apiError}</span>
        </div>
      ) : null}

      {doneBanner ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-credit/30 bg-credit/10 p-3.5 text-xs font-semibold text-credit"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{doneBanner}</span>
        </div>
      ) : null}

      {rows.length > 0 ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-ink">
              {rows.length} linha(s) válidas • {readyItems.length} vinculada(s)
              {unmatchedCount > 0 ? (
                <span className="ml-1 text-overdue">
                  • {unmatchedCount} sem participante
                </span>
              ) : null}
            </span>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-line">
            <table className="w-full min-w-[620px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-canvas text-[11px] uppercase tracking-wider text-ink-muted">
                  <th className="px-3.5 py-2.5 font-bold">Data</th>
                  <th className="px-3.5 py-2.5 font-bold">Valor</th>
                  <th className="px-3.5 py-2.5 font-bold">Remetente no extrato</th>
                  <th className="px-3.5 py-2.5 font-bold">Participante</th>
                  <th className="px-3.5 py-2.5 font-bold">Observação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line bg-surface">
                {rows.map((row) => (
                  <tr key={row.externalRef}>
                    <td className="tabular-nums-mono px-3.5 py-2.5 font-medium text-ink">
                      {formatDateBr(row.paidAt)}
                    </td>
                    <td className="tabular-nums-mono px-3.5 py-2.5 font-bold text-ink">
                      {formatCurrencyBrl(row.amountCents)}
                    </td>
                    <td className="px-3.5 py-2.5 text-ink">
                      <span>{row.sender || '—'}</span>
                      {row.autoMatched ? (
                        <span className="ml-1.5 rounded bg-credit/12 px-1.5 py-0.5 text-[10px] font-bold text-credit">
                          Auto
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <select
                        value={row.memberId}
                        onChange={(e) =>
                          handleMemberOverride(row.rowIndex, e.target.value)
                        }
                        aria-label={`Participante para ${row.sender || row.paidAt}`}
                        className={`w-full rounded-lg border px-2.5 py-1.5 text-xs font-medium focus:border-cobalt focus:outline-none ${
                          row.memberId
                            ? 'border-line bg-surface text-ink'
                            : 'border-overdue/50 bg-overdue/5 text-overdue'
                        }`}
                      >
                        <option value="">Selecionar participante...</option>
                        {members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.display_name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3.5 py-2.5 text-ink-muted">
                      {row.notes || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {preview ? (
            <div className="rounded-2xl border border-cobalt/30 bg-cobalt/[0.04] p-4 text-xs">
              <p className="font-bold text-cobalt">
                Prévia da simulação (dry run)
              </p>
              <p className="mt-1 text-ink">
                Serão inseridos{' '}
                <strong>
                  {
                    preview.results.filter((r) => r.status === 'would_insert')
                      .length
                  }
                </strong>{' '}
                lançamento(s) e ignorados{' '}
                <strong>{preview.skipped}</strong> duplicado(s).
              </p>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={running || readyItems.length === 0}
              onClick={() => void runImport(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-4 py-2.5 text-xs font-bold text-ink transition-colors hover:border-cobalt hover:text-cobalt disabled:opacity-50 cursor-pointer"
            >
              {running ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>Simular importação</span>
            </button>

            <button
              type="button"
              disabled={running || !preview || readyItems.length === 0}
              onClick={() => void runImport(false)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cobalt px-4 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-cobalt-hover disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {running ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              <span>Confirmar importação</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
