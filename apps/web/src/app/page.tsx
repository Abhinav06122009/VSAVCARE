'use client';

import React, { useEffect, useState } from 'react';
import { AuthScreen } from '@/components/AuthScreen';
import { DashboardShell } from '@/components/DashboardShell';

export default function HomePage() {
  const [session, setSession] = useState<{ token: string; user: any } | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('vsavcare_parent_session');
      if (saved) setSession(JSON.parse(saved));
    } catch {
      // ignore
    }
    setHydrated(true);
  }, []);

  if (!hydrated) return null;

  if (!session) {
    return (
      <AuthScreen
        onAuthenticated={(token, user) => {
          const next = { token, user };
          localStorage.setItem('vsavcare_parent_session', JSON.stringify(next));
          setSession(next);
        }}
      />
    );
  }

  return (
    <DashboardShell
      token={session.token}
      user={session.user}
      onLogout={() => {
        localStorage.removeItem('vsavcare_parent_session');
        setSession(null);
      }}
    />
  );
}
