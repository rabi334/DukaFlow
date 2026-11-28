import type { Metadata } from 'next';
import './globals.css';
import { ThemeProvider } from '@/components/ThemeProvider';
import { BusinessProvider } from '@/context/BusinessContext';

export const metadata: Metadata = {
  title: 'GatiiFlow – Smart Business Management Platform',
  description: 'Manage sales, inventory, purchases, expenses, staff, and business performance with GatiiFlow.',
  icons: {
    icon: '/favicon.svg',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 antialiased selection:bg-emerald-500 selection:text-white">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <BusinessProvider>{children}</BusinessProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
