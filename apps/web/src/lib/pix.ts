/**
 * Pure Brazilian Central Bank EMV / BR Code static PIX payload generator.
 * Implements TLV formatting and CRC16-CCITT (polynomial 0x1021, init 0xFFFF).
 */

function formatEmvField(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

function sanitizeAscii(input: string, maxLength: number): string {
  return (
    input
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9 .\-/]/g, '')
      .trim()
      .slice(0, maxLength) || 'RATIFY'
  );
}

/**
 * Normalizes a Brazilian PIX key for BR Code compatibility:
 * - 10 or 11 digit phone numbers (without CPF formatting) -> +55XXXXXXXXXXX
 * - Emails, EVP UUIDs, and already-prefixed +55 keys remain trimmed as-is.
 */
export function normalizePixKeyForBrCode(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (!trimmed) return '';
  if (trimmed.includes('@') || trimmed.startsWith('+')) {
    return trimmed;
  }
  const digits = trimmed.replace(/\D/g, '');
  // Brazilian mobile phone (11 digits, 3rd digit is 9) -> +55 prefix
  if (digits.length === 11 && digits[2] === '9' && !trimmed.includes('.')) {
    return `+55${digits}`;
  }
  return trimmed;
}

export function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i += 1) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export interface BuildPixPayloadParams {
  pixKey: string;
  merchantName: string;
  merchantCity?: string;
  amountCents?: number | null;
  txid?: string;
}

export function buildPixBrCode({
  pixKey,
  merchantName,
  merchantCity = 'BRASIL',
  amountCents,
  txid = 'RATIFY',
}: BuildPixPayloadParams): string {
  const normalizedKey = normalizePixKeyForBrCode(pixKey);
  if (!normalizedKey) return '';

  const gui = formatEmvField('00', 'br.gov.bcb.pix');
  const keyField = formatEmvField('01', normalizedKey);
  const merchantAccountInfo = formatEmvField('26', `${gui}${keyField}`);

  const cleanName = sanitizeAscii(merchantName.split('—')[0] || merchantName, 25);
  const cleanCity = sanitizeAscii(merchantCity, 15);
  const cleanTxid = sanitizeAscii(txid, 25).replace(/\s+/g, '') || '***';
  const additionalData = formatEmvField('62', formatEmvField('05', cleanTxid));

  const fields = [
    formatEmvField('00', '01'), // Payload Format Indicator
    merchantAccountInfo,
    formatEmvField('52', '0000'), // Merchant Category Code
    formatEmvField('53', '986'), // Currency BRL (986)
  ];

  if (amountCents && Number.isInteger(amountCents) && amountCents > 0) {
    fields.push(formatEmvField('54', (amountCents / 100).toFixed(2)));
  }

  fields.push(
    formatEmvField('58', 'BR'),
    formatEmvField('59', cleanName),
    formatEmvField('60', cleanCity),
    additionalData,
  );

  const withoutCrc = `${fields.join('')}6304`;
  return `${withoutCrc}${crc16Ccitt(withoutCrc)}`;
}
