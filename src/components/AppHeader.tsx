import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { BookOpen, FileText, Shield, Table2 } from "lucide-react";

export type AppTab = "ocr" | "gudang" | "tentang" | "rules";

interface AppHeaderProps {
  activeTab: AppTab;
  subtitle: string;
  maxWidthClass?: "max-w-6xl" | "max-w-7xl";
  rightSlot?: ReactNode;
}

const NAV_ITEMS: Array<{
  id: AppTab;
  href: string;
  label: string;
  icon: typeof FileText;
}> = [
  { id: "ocr", href: "/", label: "OCR & Setor Bahan", icon: FileText },
  { id: "gudang", href: "/sheet", label: "Gudang", icon: Table2 },
  { id: "tentang", href: "/tentang", label: "Keluarga", icon: BookOpen },
  { id: "rules", href: "/rules", label: "Rules", icon: Shield },
];

export default function AppHeader({
  activeTab,
  subtitle,
  maxWidthClass = "max-w-6xl",
  rightSlot,
}: AppHeaderProps) {
  return (
    <header className="border-b border-slate-200/80 bg-white/80 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/80">
      <div
        className={`mx-auto flex ${maxWidthClass} flex-col gap-3 px-4 py-3.5 sm:px-6 lg:flex-row lg:items-center lg:justify-between`}
      >
        <Link href="/tentang" className="group flex min-w-0 items-center gap-3">
          <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-amber-500/30 bg-slate-950 shadow-sm sm:h-11 sm:w-11">
            <Image
              src="/images/rockfeller-logo.jpg"
              alt="Logo Rockfeller Family"
              fill
              sizes="44px"
              className="object-cover transition group-hover:scale-105"
              priority
            />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <h1 className="text-base font-semibold tracking-tight sm:text-xl">
                Rockfeller Deposit
              </h1>
              <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 sm:text-[11px] dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
                Roda Keberlangsungan Keluarga
              </span>
            </div>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {subtitle}
            </p>
          </div>
        </Link>

        <div className="flex w-full flex-col gap-2 text-xs lg:w-auto lg:flex-row lg:items-center lg:gap-3">
          <nav className="grid w-full grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1 font-medium sm:inline-flex sm:w-auto sm:flex-wrap dark:border-slate-800 dark:bg-slate-800/80">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === activeTab;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 transition sm:min-h-0 sm:justify-start sm:px-3 ${
                    isActive
                      ? "bg-white text-indigo-600 shadow-xs dark:bg-slate-900 dark:text-indigo-400"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {rightSlot && (
            <div className="flex flex-wrap items-center gap-2">{rightSlot}</div>
          )}
        </div>
      </div>
    </header>
  );
}
