'use client';

import React from 'react';
import Link from 'next/link';
import { Menu, CreditCard } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useBusiness, formatHeaderBusinessLabel } from '@/context/BusinessContext';

interface HeaderProps {
  onOpenMobileMenu: () => void;
  title: string;
  subtitle?: string;
}

export function Header({ onOpenMobileMenu, title, subtitle }: HeaderProps) {
  const { isLoading, activeOrg, activeBranch } = useBusiness();
  const resolvedSubtitle = subtitle ?? formatHeaderBusinessLabel(activeOrg, activeBranch);

  return (
    <header className="sticky top-0 z-30 h-16 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex items-center justify-between px-4 sm:px-6">
      <div className="flex items-center gap-3">
        <button
          onClick={onOpenMobileMenu}
          className="p-2 -ml-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden"
          aria-label="Open mobile menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100 leading-tight">
            {title}
          </h1>
          {!subtitle && isLoading ? (
            <div
              data-testid="header-loading"
              className="h-3.5 w-36 mt-1 rounded bg-slate-200 dark:bg-slate-700 animate-pulse hidden sm:block"
            />
          ) : resolvedSubtitle ? (
            <p
              data-testid="header-business-identity"
              className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block"
            >
              {resolvedSubtitle}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        {/* Quick Launch POS Button */}
        <Link
          href="/pos"
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs sm:text-sm shadow-sm transition-all hover:shadow"
        >
          <CreditCard className="w-4 h-4" />
          <span className="hidden sm:inline">Launch POS</span>
          <span className="sm:hidden">POS</span>
        </Link>

        {/* Theme Toggle (Dark / Light) */}
        <ThemeToggle />
      </div>
    </header>
  );
}
