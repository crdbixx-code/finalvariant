import crypto from 'crypto';

/* ==========================================
   Cloudflare R2 — minimal S3-compatible client (SigV4)
   Credentials come from environment secrets only:
     R2_ENDPOINT          e.g. https://<account_id>.r2.cloudflarestorage.com
     R2_ACCESS_KEY_ID     R2 S3 token access key
     R2_SECRET_ACCESS_KEY R2 S3 token secret
   ========================================== */

export interface R2ProbeResult {
  configured: boolean;
  state: 'active' | 'pending_activation' | 'invalid_credentials' | 'unreachable' | 'error' | 'not_configured';
  detail?: string;
  buckets?: string[];
}

interface R2Creds {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
}

function readR2Creds(): R2Creds | null {
  const endpoint = process.env.R2_ENDPOINT?.trim() || '';
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || '';
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || '';
  if (!endpoint || !accessKeyId || !secretAccessKey) return null;
  let accountId = '';
  try {
    accountId = new URL(endpoint).hostname.split('.')[0];
  } catch {
    return null;
  }
  if (!/^[0-9a-f]{32}$/i.test(accountId)) return null;
  return { accountId, accessKeyId, secretAccessKey };
}

function sha256Hex(data: crypto.BinaryLike): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacRaw(key: crypto.BinaryLike, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function r2Host(accountId: string): string {
  return `${accountId}.r2.cloudflarestorage.com`;
}

async function r2SignedFetch(
  creds: R2Creds,
  method: string,
  canonicalPath: string,
  body?: Buffer,
  contentType?: string
): Promise<Response> {
  const host = r2Host(creds.accountId);
  const now = new Date();
  const amzDate = `${now.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
  const date = amzDate.slice(0, 8);
  const scope = `${date}/auto/s3/aws4_request`;
  const payloadHash = sha256Hex(body ?? '');

  const headers: Record<string, string> = {
    host,
    'x-amz-date': amzDate,
    'x-amz-content-sha256': payloadHash,
  };
  if (contentType) headers['content-type'] = contentType;

  const signedNames = Object.keys(headers).sort();
  const canonicalHeaders = signedNames.map((h) => `${h}:${headers[h]}\n`).join('');
  const canonicalRequest = [method, canonicalPath, '', canonicalHeaders, signedNames.join(';'), payloadHash].join('\n');
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${sha256Hex(canonicalRequest)}`;

  let signingKey: Buffer = hmacRaw(`AWS4${creds.secretAccessKey}`, date);
  signingKey = hmacRaw(signingKey, 'auto');
  signingKey = hmacRaw(signingKey, 's3');
  signingKey = hmacRaw(signingKey, 'aws4_request');
  const signature = crypto.createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');

  return fetch(`https://${host}${canonicalPath}`, {
    method,
    headers: {
      ...headers,
      Authorization: `AWS4-HMAC-SHA256 Credential=${creds.accessKeyId}/${scope}, SignedHeaders=${signedNames.join(';')}, Signature=${signature}`,
    },
    body: body && body.length > 0 ? new Uint8Array(body) : undefined,
  });
}

function classifyStatus(status: number, bodyText: string): Pick<R2ProbeResult, 'state' | 'detail'> {
  const snippet = bodyText.slice(0, 220).replace(/\s+/g, ' ').trim();
  if (status === 403 || status === 401) {
    if (/InvalidAccessKeyId|SignatureDoesNotMatch|InvalidSecurity/i.test(bodyText)) {
      return { state: 'invalid_credentials', detail: snippet || 'R2 rejected the S3 credentials' };
    }
    return { state: 'pending_activation', detail: snippet || 'R2 access denied — account may not have R2 activated' };
  }
  return { state: 'error', detail: `S3 API returned HTTP ${status}: ${snippet}` };
}

/** Live probe: ListBuckets against the account S3 endpoint. */
export async function probeR2(): Promise<R2ProbeResult> {
  const creds = readR2Creds();
  if (!creds) return { configured: false, state: 'not_configured' };

  try {
    const res = await r2SignedFetch(creds, 'GET', '/');
    const text = await res.text();
    if (res.ok) {
      const buckets = [...text.matchAll(/<Name>([^<]+)<\/Name>/g)].map((m) => m[1]);
      return { configured: true, state: 'active', buckets, detail: 'live bucket API verified' };
    }
    return { configured: true, ...classifyStatus(res.status, text) };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    // Unactivated R2 accounts abort the TLS handshake at the S3 edge.
    return {
      configured: true,
      state: 'pending_activation',
      detail: `endpoint unreachable (${detail}) — enable R2 in the Cloudflare dashboard to activate`,
    };
  }
}

/** Upload an object to an R2 bucket. */
export async function r2PutObject(bucket: string, key: string, data: Buffer, contentType = 'application/octet-stream'): Promise<void> {
  const creds = readR2Creds();
  if (!creds) throw new Error('R2 is not configured (R2_ENDPOINT / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY)');
  const path = `/${encodeURIComponent(bucket)}/${key.split('/').map(encodeURIComponent).join('/')}`;
  const res = await r2SignedFetch(creds, 'PUT', path, data, contentType);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`R2 PUT failed (HTTP ${res.status}): ${text.slice(0, 200)}`);
  }
}

/** Download an object from an R2 bucket. */
export async function r2GetObject(bucket: string, key: string): Promise<Buffer> {
  const creds = readR2Creds();
  if (!creds) throw new Error('R2 is not configured (R2_ENDPOINT / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY)');
  const path = `/${encodeURIComponent(bucket)}/${key.split('/').map(encodeURIComponent).join('/')}`;
  const res = await r2SignedFetch(creds, 'GET', path);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`R2 GET failed (HTTP ${res.status}): ${text.slice(0, 200)}`);
  }
  return Buffer.from(await res.arrayBuffer());
}
