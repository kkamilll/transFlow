import type { ClientData, DatabaseData, Session } from '@/types/fleet';
import { visibleData } from '../core/visible';

/** Whether an account has two-step login on (admin's secret lives in meta). */
export const hasTwoFactor = (db: DatabaseData, id: string) =>
  id === 'admin' ? !!db.meta.adminTotp && process.env.ADMIN_2FA_RESET !== 'true' : !!db.users.find((u) => u.id === id)?.totpSecret;

export const clientDataFor = (db: DatabaseData, user: Session): ClientData =>
  visibleData(db, user, {
    twoFactor: hasTwoFactor(db, user.id),
    features: { email: !!process.env.SMTP_HOST, gps: (process.env.GPS_TOKEN?.length ?? 0) >= 24, backup: process.env.BACKUP !== 'off' },
  });
