import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'VSAVCARE | Cross-Platform Parental Control Suite',
  description: 'Parent control plane for Android & iOS screen time, live remote context, content safety, web filtering, and family coordination.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
