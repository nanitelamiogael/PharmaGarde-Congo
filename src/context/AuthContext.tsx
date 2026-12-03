import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiFetch } from '../lib/api';
import {
  AppNotification,
  AppUser,
  CustomerRequest,
  MedicalConsultation,
  PaymentRecord,
  Prescription,
} from '../types';

interface AuthContextValue {
  firebaseUser: User | null;
  appUser: AppUser | null;
  myRequests: CustomerRequest[];
  myPrescriptions: Prescription[];
  myPayments: PaymentRecord[];
  myConsultations: MedicalConsultation[];
  notifications: AppNotification[];
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  markNotificationRead: (id: number) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [myRequests, setMyRequests] = useState<CustomerRequest[]>([]);
  const [myPrescriptions, setMyPrescriptions] = useState<Prescription[]>([]);
  const [myPayments, setMyPayments] = useState<PaymentRecord[]>([]);
  const [myConsultations, setMyConsultations] = useState<MedicalConsultation[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) {
      setAppUser(null);
      setMyRequests([]);
      setMyPrescriptions([]);
      setMyPayments([]);
      setMyConsultations([]);
      setNotifications([]);
      return;
    }
    try {
      const [meData, notifData] = await Promise.all([
        apiFetch<{
          user: AppUser;
          myRequests: CustomerRequest[];
          myPrescriptions: Prescription[];
          myPayments: PaymentRecord[];
          myConsultations: MedicalConsultation[];
        }>('/api/auth/me'),
        apiFetch<AppNotification[]>('/api/notifications'),
      ]);
      setAppUser(meData.user);
      setMyRequests(meData.myRequests);
      setMyPrescriptions(meData.myPrescriptions ?? []);
      setMyPayments(meData.myPayments ?? []);
      setMyConsultations(meData.myConsultations ?? []);
      setNotifications(notifData);
      setAuthError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur de synchronisation';
      setAuthError(msg);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await refreshProfile();
      } else {
        setAppUser(null);
        setMyRequests([]);
        setMyPrescriptions([]);
        setMyPayments([]);
        setMyConsultations([]);
        setNotifications([]);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, [refreshProfile]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
      await refreshProfile();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connexion annulée ou impossible.';
      setAuthError(msg);
      throw err;
    }
  };

  const logout = async () => {
    await signOut(auth);
    setAppUser(null);
    setMyRequests([]);
    setMyPrescriptions([]);
    setMyPayments([]);
    setMyConsultations([]);
    setNotifications([]);
  };

  const markNotificationRead = async (id: number) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        appUser,
        myRequests,
        myPrescriptions,
        myPayments,
        myConsultations,
        notifications,
        loading,
        authError,
        signInWithGoogle,
        logout,
        refreshProfile,
        markNotificationRead,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth doit être utilisé dans AuthProvider');
  }
  return ctx;
}
