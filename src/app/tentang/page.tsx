import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Crown,
  Hammer,
  Handshake,
  HeartHandshake,
  Quote,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import AppHeader from "@/components/AppHeader";

export const metadata: Metadata = {
  title: "Keluarga & Struktur — Rockfeller Deposit",
  description:
    "Asal usul, nilai keluarga, dan struktur organisasi Rockfeller Family (Roda Keberlangsungan Keluarga).",
};

const PILLARS = [
  {
    title: "Kejujuran",
    description:
      "Modal pertama saat tidak punya apa-apa—yang membuat pemasok dan pemilik usaha menaruh kepercayaan.",
    icon: ShieldCheck,
  },
  {
    title: "Kepercayaan",
    description:
      "Jalur distribusi tumbuh pelan tapi pasti karena setiap setoran dan janji dijaga dengan tanggung jawab.",
    icon: HeartHandshake,
  },
  {
    title: "Persaudaraan",
    description:
      "Setiap celah yang terbuka bukan untuk dinikmati sendiri, melainkan ruang kerja bagi seluruh saudara di bawah satu atap.",
    icon: Users,
  },
];

interface MemberInfo {
  name: string;
  alias: string;
  role: string;
}

interface DivisionGroup {
  title: string;
  subtitle: string;
  note?: string;
  accentClass: string;
  icon: typeof Crown;
  members: MemberInfo[];
}

const DIVISIONS: DivisionGroup[] = [
  {
    title: "Pimpinan Tertinggi (The Heads)",
    subtitle: "Pengarah skema bisnis, stabilitas internal, dan jalur negosiasi utama",
    accentClass:
      "border-amber-200 bg-amber-50/70 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200",
    icon: Crown,
    members: [
      {
        name: "Wahyu",
        alias: "The Architect (The Patriarch)",
        role: "Kepala Keluarga & Promosi Whitelist dan Badside. Otak di balik skema bisnis keluarga sekaligus wajah terhormat saat bernegosiasi dengan instansi resmi/whitelist dan para petinggi badside.",
      },
      {
        name: "Acil",
        alias: "The Enforcer (The Co-Founder)",
        role: "Kepala Keluarga. Menjaga kestabilan internal, mengawasi operasional lapangan, dan memastikan seluruh roda distribusi berjalan tanpa hambatan.",
      },
    ],
  },
  {
    title: "Eksekutor Penjualan (The Closer)",
    subtitle: "Pusat kendali transaksi akhir dan arus keuangan keluarga",
    accentClass:
      "border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200",
    icon: Scale,
    members: [
      {
        name: "Diki",
        alias: "The Merchant (The Vault)",
        role: "Satu-satunya pemegang kendali transaksi penjualan akhir. Semua arus barang disnaker dan perputaran uang bersih maupun kotor bermuara padanya.",
      },
    ],
  },
  {
    title: "Divisi Promosi Badside (The Shadow Brokers)",
    subtitle: "Jalur suplai dan negosiasi dunia bawah serta area abu-abu",
    accentClass:
      "border-rose-200 bg-rose-50/70 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200",
    icon: ShieldAlert,
    members: [
      {
        name: "Steven",
        alias: "The Shadow (The Smuggler)",
        role: "Penghubung ke dunia bawah (badside). Bergerak senyap memasok kebutuhan material seperti hasil tambang dan recycle untuk geng atau mafia.",
      },
      {
        name: "Wayne",
        alias: "The Viper (The Fixer)",
        role: "Negosiator lapangan untuk area abu-abu dan badside. Licin dalam berdiplomasi dan memastikan suplai keluarga selalu jadi prioritas utama para bos kriminal.",
      },
    ],
  },
  {
    title: "Divisi Promosi Whitelist (The Ambassadors)",
    subtitle: "Kemitraan jangka panjang dengan bisnis legal & instansi resmi",
    note: "Selain Wahyu yang merangkap di divisi ini",
    accentClass:
      "border-indigo-200 bg-indigo-50/70 text-indigo-800 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-200",
    icon: Handshake,
    members: [
      {
        name: "Kocu",
        alias: "The Diplomat",
        role: "Pembuka jalur kerja sama jangka panjang dengan pemilik restoran, bengkel mekanik, dan konter HP lewat pendekatan yang ramah dan meyakinkan.",
      },
      {
        name: "Boneng",
        alias: "The Hustler",
        role: "Spesialis jemput bola dan lobi cepat. Selalu punya cara untuk meyakinkan klien whitelist agar mengambil stok pertanian dan peternakan dari Rockfeller.",
      },
      {
        name: "Kala",
        alias: "The Orator",
        role: "Juru bicara karismatik yang pandai merangkai kata untuk mengunci kontrak suplai rutin dengan bisnis-bisnis legal di penjuru kota.",
      },
    ],
  },
  {
    title: "Tulang Punggung Lapangan (Core Workers)",
    subtitle: "Motor penggerak utama di sektor produksi & logistik",
    note: "Semua anggota tetap turun menjadi worker, dengan dua motor penggerak utama berikut",
    accentClass:
      "border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200",
    icon: Hammer,
    members: [
      {
        name: "Botak Ryan",
        alias: "The Hammer (The Foreman)",
        role: "Mandor lapangan yang paling keras bekerja di area tambang dan recycle, memastikan kuota barang mentah selalu terpenuhi sebelum tenggat waktu.",
      },
      {
        name: "Ujang",
        alias: "The Harvester (The Mule)",
        role: "Ujung tombak logistik, pertanian, dan peternakan. Memastikan gudang tidak pernah kehabisan stok untuk dipasarkan.",
      },
    ],
  },
];

export default function TentangPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <AppHeader
        activeTab="tentang"
        subtitle="Asal usul, nilai keluarga, dan struktur organisasi Rockfeller Family"
      />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        {/* Hero with Official Crest Logo */}
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="grid items-center gap-6 bg-slate-950 p-6 text-white sm:grid-cols-[220px_1fr] sm:p-8">
            <div className="relative mx-auto aspect-square w-44 overflow-hidden rounded-2xl border border-amber-500/30 bg-black shadow-lg sm:w-full">
              <Image
                src="/images/rockfeller-logo.jpg"
                alt="Logo Resmi Rockfeller Family"
                fill
                sizes="(max-width: 640px) 176px, 220px"
                className="object-cover"
                priority
              />
            </div>

            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
                The Suppliers of Kota Jawara
              </div>
              <h2 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Rockfeller — &ldquo;Roda Keberlangsungan Keluarga&rdquo;
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
                Sebuah nama yang lahir dari ketabahan seorang Emak di desa yang
                menolak membiarkan kemiskinan menutup pintu damai bagi anak-anaknya.
              </p>
            </div>
          </div>

          <div className="p-6 sm:p-8">
            {/* Quote from Emak */}
            <blockquote className="rounded-2xl border border-indigo-200/80 bg-indigo-50/60 p-5 dark:border-indigo-900/60 dark:bg-indigo-950/30">
              <div className="flex items-start gap-3">
                <Quote className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                <div>
                  <p className="text-sm leading-relaxed font-medium text-indigo-950 italic sm:text-base dark:text-indigo-100">
                    &ldquo;Kota itu keras, Nak. Kalau kamu berhasil membuka satu
                    celah, jangan tutup buat dirimu sendiri. Tarik adik-adikmu—karena
                    kalian cuma punya satu sama lain.&rdquo;
                  </p>
                  <footer className="mt-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                    — Pesan Emak saat melepas anak sulungnya ke kota
                  </footer>
                </div>
              </div>
            </blockquote>

            {/* Story body */}
            <div className="mt-6 space-y-4 text-sm leading-7 text-slate-700 sm:text-[15px] dark:text-slate-300">
              <p>
                Di balik bilik desa yang kerap bocor saat hujan, Emak menyambung
                hidup dari sisa-sisa tenaga yang hampir habis. Saat melepas anak
                sulungnya berangkat ke kota dengan uang seadanya dan baju yang
                warnanya sudah pudar, Emak menggenggam tangannya sambil menahan
                getir—titipan pesan itulah yang kelak menjadi kompas keluarga.
              </p>

              <p>
                Di kota, hari-hari pertama terasa seperti tamparan. Dompet menipis,
                langkah sering buntu, sampai ia diterima di sebuah resto. Di balik
                uap panas dapur dan hiruk-pikuk bongkar muat subuh hari, ia tidak
                cuma mengejar upah—ia membaca denyut kota. Dari obrolan singkat
                dengan sopir logistik, pemasok bahan, sampai pemilik usaha yang
                sering kewalahan stok, relasi tumbuh pelan tapi pasti. Kejujurannya
                yang jarang ditemui membuat orang-orang menaruh kepercayaan; dari
                yang tadinya cuma menumpang napas, ia mulai bisa bertahan dengan
                nyaman.
              </p>

              <p>
                Titik baliknya datang ketika ia melihat celah paling nyata: kota
                selalu rakus akan pasokan, tapi sering pincang di jalur distribusi.
                Ia pun merangkai jaringan suplai yang memenuhi segala kebutuhan
                kota—bukan cuma satu jenis barang, melainkan apa saja yang
                dibutuhkan agar roda kota terus berputar. Begitu jalurnya kuat, ia
                menepati janji pada Emak: memanggil adik-adiknya ke kota, memberi
                mereka ruang kerja, dan menyatukan persaudaraan di bawah satu atap
                perjuangan.
              </p>

              <p>
                Lucunya, semakin besar jalur yang mereka pegang, semakin sederhana
                tujuan mereka. Bukan buat pamer kuasa atau bikin keributan—yang
                mereka cari sejak awal cuma satu: kedamaian dan hidup yang cukup
                tanpa harus saling menjatuhkan.
              </p>

              <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-100">
                Dari sunyinya desa hingga riuh pasokan kota, Rockfeller berdiri
                tegak sebagai keluarga yang menjaga kejujuran, kepercayaan, dan
                persaudaraan tetap hidup.
              </p>
            </div>
          </div>
        </section>

        {/* Pillars */}
        <section className="mt-6 grid gap-4 sm:grid-cols-3">
          {PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {pillar.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {pillar.description}
                </p>
              </div>
            );
          })}
        </section>

        {/* Struktur Keluarga */}
        <section className="mt-8 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                Struktur Keluarga &amp; Pembagian Tugas
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Everyone is a worker — semua anggota tetap turun ke lapangan
                menjaga pasokan keluarga.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {DIVISIONS.map((division) => {
              const Icon = division.icon;
              return (
                <div
                  key={division.title}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${division.accentClass}`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          {division.title}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {division.subtitle}
                        </p>
                      </div>
                    </div>

                    {division.note && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {division.note}
                      </span>
                    )}
                  </div>

                  <div
                    className={`mt-4 grid gap-3 ${
                      division.members.length >= 3
                        ? "sm:grid-cols-3"
                        : division.members.length === 2
                          ? "sm:grid-cols-2"
                          : "grid-cols-1"
                    }`}
                  >
                    {division.members.map((member) => (
                      <div
                        key={member.name}
                        className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                            {member.name}
                          </h4>
                          <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                            {member.alias}
                          </span>
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {member.role}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Bagan Struktur Resmi */}
        <section className="mt-8 overflow-hidden rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Bagan Struktur Resmi
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Visual struktur organisasi Rockfeller Family
              </p>
            </div>
            <a
              href="/images/rockfeller-structure.jpg"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Lihat Ukuran Penuh
            </a>
          </div>

          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 dark:border-slate-800">
            <Image
              src="/images/rockfeller-structure.jpg"
              alt="Bagan Struktur Keluarga Rockfeller Family"
              fill
              sizes="(max-width: 1024px) 100vw, 960px"
              className="object-contain"
            />
          </div>
        </section>

        {/* Quick actions */}
        <section className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Siap mencatat setoran bahan atau mengecek stok gudang hari ini?
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
            >
              OCR &amp; Setor Bahan
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/sheet"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Buka Gudang
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
