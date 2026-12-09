import {database} from './server';

export const deletionPath = '/account-deletion';
export const deletionPrefix = 'account:delete:';
export const receiptPrefix = 'account:delete-receipt:';
export const revokedPrefix = 'account:deleted-login:';
export const pendingDeletionKey = (ownerId: string) => deletionPrefix + ownerId;
export const deletionReceiptCookie = (secure: boolean) => (secure ? '__Host-' : '') + 'hirlo_deletion_receipt';

export type DeletionRequest = {
  ownerId: string;
  providerUserId: string;
  revokedKey: string;
  receiptKey: string;
  readyAt: number;
  leaseUntil: number;
};

export async function accountDeletionPending(ownerId: string) {
  return !!await database().prepare('SELECT id FROM sync_state WHERE id=?').bind(pendingDeletionKey(ownerId)).first();
}

export async function requestAccountDeletion(
  ownerId: string, providerUserId: string, receiptKey: string, revokedKey: string,
) {
  const db = database();
  const key = pendingDeletionKey(ownerId);
  const now = Date.now();
  // Let already-authorized requests drain after sessions and the mandate are revoked.
  const request: DeletionRequest = {ownerId, providerUserId, receiptKey, revokedKey, readyAt: now + 300000, leaseUntil: 0};
  const [inserted] = await db.batch([
    db.prepare('INSERT OR IGNORE INTO sync_state (id,data) VALUES (?,?)').bind(key, JSON.stringify(request)),
    db.prepare(`INSERT OR IGNORE INTO sync_state (id,data) SELECT ?,?
      WHERE EXISTS (SELECT 1 FROM sync_state WHERE id=? AND json_extract(data,'$.receiptKey')=?)`)
      .bind(receiptKey, JSON.stringify({status:'pending'}), key, receiptKey),
    db.prepare("DELETE FROM sync_state WHERE id='agent:mandate:' || ?")
      .bind(ownerId),
    db.prepare('DELETE FROM auth_sessions WHERE owner_id=?').bind(ownerId),
  ]);
  return inserted.meta.changes > 0;
}

export async function accountDeletionStatus(receiptHash: string): Promise<'pending' | 'complete' | null> {
  const row = await database().prepare('SELECT data FROM sync_state WHERE id=?')
    .bind(receiptPrefix + receiptHash).first<{data:string}>();
  if (!row) return null;
  const {status, expiresAt} = JSON.parse(row.data) as {status:string; expiresAt?:number};
  if (status === 'complete') return expiresAt && expiresAt > Date.now() ? 'complete' : null;
  return status === 'pending' ? 'pending' : null;
}
