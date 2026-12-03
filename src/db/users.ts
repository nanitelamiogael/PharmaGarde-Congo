import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

const OWNER_ADMIN_EMAIL = 'nanitelamiogael@gmail.com';

export async function getOrCreateUser(uid: string, email: string, displayName?: string) {
  try {
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length > 0) {
      if (existing[0].email !== email) {
        const updated = await db
          .update(users)
          .set({ email })
          .where(eq(users.uid, uid))
          .returning();
        return updated[0];
      }
      return existing[0];
    }

    const allUsers = await db.select({ id: users.id }).from(users).limit(1);
    const isInitialAdmin =
      email.toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase() || allUsers.length === 0;

    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName || email.split('@')[0] || 'Utilisateur',
        phone: '',
        role: isInitialAdmin ? 'admin' : 'citizen',
        pharmacyId: isInitialAdmin ? 1 : null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database error in getOrCreateUser:', error);
    throw new Error('Impossible de synchroniser le profil utilisateur.', { cause: error });
  }
}

export async function getUserByUid(uid: string) {
  try {
    const result = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return result[0] ?? null;
  } catch (error) {
    console.error('Database error in getUserByUid:', error);
    throw new Error('Erreur lors de la lecture du profil utilisateur.', { cause: error });
  }
}
