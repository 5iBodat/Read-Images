"use client";

import { useMemo, useState } from "react";
import { Radio, Search, ShieldAlert, X } from "lucide-react";
import AppHeader from "@/components/AppHeader";

interface RulePoint {
  title?: string;
  body: string;
  subPoints?: string[];
  sanction?: string;
}

interface RuleSection {
  number: number;
  title: string;
  highlight?: string;
  points: RulePoint[];
  footerSanction?: string;
}

const RULE_SECTIONS: RuleSection[] = [
  {
    number: 1,
    title: "Etika, Sikap & Perilaku Anggota",
    points: [
      {
        title: "Dilarang Melakukan Tindakan Kejahatan",
        body: "Setiap anggota dilarang melakukan segala bentuk tindakan kriminal atau kejahatan yang dapat merugikan nama baik keluarga maupun anggota lainnya.",
        sanction: "Warning hingga dikeluarkan dari keluarga.",
      },
      {
        title: "Mematuhi Peraturan Kota",
        body: "Seluruh anggota wajib mematuhi peraturan dan ketentuan yang berlaku di Kota Jawara Royale.",
        sanction:
          "Warning → Dinonaktifkan sementara dari keluarga → Dikeluarkan dari keluarga.",
      },
      {
        title: "Saling Menghargai",
        body: "Dilarang saling menghina, mengolok-olok, atau merendahkan sesama anggota secara berlebihan. Bercanda diperbolehkan selama masih dalam batas kewajaran, norma sosial, dan tidak menyinggung perasaan orang lain.",
      },
      {
        title: "Menjaga Kekompakan",
        body: "Setiap anggota wajib menjaga solidaritas, saling membantu, saling melindungi, dan tidak menjatuhkan satu sama lain. Nama baik keluarga merupakan tanggung jawab bersama.",
      },
    ],
  },
  {
    number: 2,
    title: "Modal & Kas Mingguan",
    highlight: "Ditiadakan sampai batas yang tidak ditentukan.",
    points: [],
  },
  {
    number: 3,
    title: "Pembagian Hasil (Payout Mingguan)",
    points: [
      {
        title: "Paten Inti",
        body: "Wahyu, Acil, dan Diki wajib menyetor barang apa pun senilai Rp2.000.000 ke keluarga.",
      },
      {
        title: "Anggota",
        body: "Anggota wajib menyetor barang apa pun senilai Rp1.500.000 ke keluarga.",
      },
      {
        title: "Aturan Setelah Batas Terpenuhi",
        body: "Setelah batas setoran wajib tercapai, setiap barang apa pun yang disetor berikutnya akan langsung diuangkan.",
      },
      {
        title: "Pembagian Hasil Hari Sabtu",
        body: "Setiap hari Sabtu dilakukan pembagian sebesar 50% dari setoran yang berlaku.",
        subPoints: [
          "Khusus untuk ketujuh anggota dengan setoran wajib Rp1.500.000, bagian maksimalnya ditetapkan sebesar Rp800.000 (mendapat bonus Rp50.000 dari hitungan 50% sebesar Rp750.000).",
          "Setoran Rp2.000.000 = bagian Rp1.000.000",
          "Setoran wajib Rp1.500.000 (7 anggota) = bagian maksimal Rp800.000",
          "Setoran Rp1.000.000 = bagian Rp500.000 dst.",
        ],
      },
    ],
  },
  {
    number: 4,
    title: "Makan, Bensin & Servis Kendaraan",
    points: [
      {
        title: "Makan di Rumah",
        body: "Maksimal 5 porsi kecil / hari (10 porsi kecil = 1 porsi besar). Diutamakan mengambil per 5 porsi kecil terlebih dahulu.",
      },
      {
        title: "Bensin",
        body: "Biaya bensin ditanggung dan diisi masing-masing oleh setiap anggota keluarga.",
      },
      {
        title: "Servis Gratis",
        body: "Berlaku setiap hari Rabu dan Sabtu untuk kendaraan seluruh anggota keluarga.",
      },
      {
        title: "Reimburse",
        body: "Hanya berlaku untuk kebutuhan operasional yang sah di luar fasilitas di atas, dengan persetujuan pengurus inti dan disertai bukti yang jelas.",
      },
    ],
  },
  {
    number: 5,
    title: "Sistem Kunci Rumah (House Key)",
    points: [
      {
        title: "Pembagian Kunci Gratis",
        body: "Dari total 5 kunci rumah gratis yang diberikan pemerintah, 3 kunci utama menjadi hak tetap Wahyu, Acil, dan Diki.",
      },
      {
        title: "Alasan Kunci Utama",
        body: "Diki mendapatkan hak kunci tetap karena memegang kendali atas penjualan dan pengelolaan hasil usaha keluarga.",
      },
      {
        title: "2 Kunci Anggota Aktif",
        body: "Sisa 2 kunci gratis akan diberikan kepada 2 anggota dengan jumlah setoran bahan terbanyak dalam periode mingguan.",
      },
      {
        title: "Evaluasi Mingguan",
        body: "Penerima 2 kunci anggota aktif dapat berubah setiap minggu berdasarkan jumlah setoran bahan. Dengan demikian, kesempatan diberikan secara adil kepada anggota yang paling berkontribusi.",
      },
      {
        title: "Pembelian Kunci Pribadi",
        body: "Anggota yang ingin memiliki kunci rumah sendiri di luar pembagian gratis diperbolehkan membuka tiket kepada pihak Jawara Royale untuk melakukan pembelian.",
        subPoints: ["Harga 1 kunci: Rp50.000."],
      },
    ],
  },
  {
    number: 6,
    title: "Penyelesaian Masalah Internal",
    points: [
      {
        body: "Apabila terjadi perselisihan, kesalahpahaman, atau masalah internal antaranggota, wajib diselesaikan secara kekeluargaan melalui musyawarah.",
      },
      {
        body: "Penyelesaian masalah wajib disaksikan oleh minimal salah satu pengurus inti, yaitu Wahyu atau Acil.",
      },
      {
        body: "Seluruh anggota keluarga diperbolehkan ikut menyaksikan apabila memungkinkan.",
      },
      {
        body: "Dilarang menyelesaikan masalah dengan saling menyerang, memperkeruh suasana, atau membawa konflik internal ke luar keluarga.",
      },
      {
        body: "Setiap anggota wajib bersikap terbuka, saling mendengarkan, dan menghormati keputusan hasil musyawarah.",
      },
    ],
  },
  {
    number: 7,
    title: "Kewajiban Setoran Bahan",
    points: [
      {
        title: "Setoran Bersifat Wajib",
        body: "Setiap anggota aktif wajib memberikan setoran bahan minimal satu kali dalam setiap minggu.",
      },
      {
        title: "Target Aktivitas",
        body: "Dalam satu minggu, anggota diharapkan masuk dan berkontribusi selama 1–3 hari dengan melakukan setoran bahan.",
      },
      {
        title: "Tidak Ada Setoran",
        body: "Apabila anggota tidak melakukan setoran bahan selama 2 minggu berturut-turut tanpa alasan yang jelas dan dapat diterima, pengurus berhak memberikan sanksi.",
        sanction:
          "Warning hingga dikeluarkan dari keluarga, tergantung kondisi dan tingkat pelanggaran.",
      },
      {
        title: "Tanggung Jawab Anggota",
        body: "Setiap anggota diharapkan memiliki kontribusi nyata terhadap keberlangsungan usaha dan kebutuhan keluarga.",
      },
      {
        title: "Prioritas Real Life (OOC)",
        body: "Keluarga tetap mengutamakan urusan kehidupan nyata. Apabila terdapat kesibukan atau kepentingan OOC yang menyebabkan tidak dapat aktif, anggota wajib menginformasikan kepada kepala keluarga atau pengurus inti.",
      },
    ],
  },
  {
    number: 8,
    title: "Pekerjaan Whitelist & Fraksi",
    points: [
      {
        title: "Pekerjaan Whitelist",
        body: "Setiap anggota sangat dianjurkan untuk mengikuti pekerjaan whitelist yang tersedia di kota, seperti Polisi, EMS, Mekanik, dan pekerjaan resmi lainnya.",
      },
      {
        body: "Keikutsertaan dalam pekerjaan whitelist bertujuan untuk menambah pengalaman, memperluas relasi, serta mendukung aktivitas dan perkembangan keluarga.",
      },
      {
        title: "Larangan Fraksi Badside",
        body: "Seluruh anggota keluarga dilarang bergabung atau menjadi bagian dari fraksi Badside.",
        sanction:
          "Warning hingga dikeluarkan dari keluarga, sesuai tingkat pelanggaran.",
      },
    ],
  },
  {
    number: 9,
    title: "Aktivitas & Solidaritas Keluarga",
    points: [
      {
        body: "Setiap anggota diharapkan menjaga keaktifan dan berpartisipasi dalam kegiatan keluarga.",
      },
      {
        body: "Anggota wajib menjaga komunikasi dengan pengurus apabila berhalangan hadir atau tidak dapat menjalankan kewajiban mingguan.",
      },
      {
        body: "Utamakan kepentingan dan kekompakan keluarga tanpa mengesampingkan urusan kehidupan nyata.",
      },
      {
        body: "Saling membantu ketika ada anggota yang membutuhkan bantuan, baik dalam pekerjaan, kegiatan keluarga, maupun situasi lainnya.",
      },
      {
        body: "Jangan bersikap individualis. Keberhasilan keluarga merupakan hasil kerja sama seluruh anggota.",
      },
    ],
  },
  {
    number: 10,
    title: "Larangan Mixing (IC & OOC)",
    points: [
      {
        title: "Dilarang Melakukan Mixing",
        body: "Setiap anggota dilarang mencampuradukkan aktivitas atau informasi IC (In Character) dengan OOC (Out of Character).",
      },
      {
        body: "Dilarang menggunakan komunikasi OOC, seperti Discord atau platform komunikasi luar kota, untuk membicarakan, mengarahkan, atau mengoordinasikan aktivitas yang sedang berlangsung secara IC di dalam kota.",
      },
      {
        body: "Dilarang membawa informasi yang diperoleh secara OOC ke dalam aktivitas IC, maupun sebaliknya.",
      },
      {
        body: "Setiap anggota wajib memahami batasan antara kehidupan karakter di dalam kota (IC) dan komunikasi kehidupan nyata (OOC).",
      },
      {
        body: "Apabila terdapat kebutuhan komunikasi OOC, pastikan tidak digunakan untuk memengaruhi jalannya roleplay atau memberikan keuntungan IC.",
      },
    ],
    footerSanction:
      "Warning → Sanksi lanjutan hingga dikeluarkan dari keluarga, sesuai tingkat pelanggaran dan keputusan pengurus inti.",
  },
];

export default function RulesView() {
  const [search, setSearch] = useState("");

  const filteredSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return RULE_SECTIONS;

    return RULE_SECTIONS.filter((sec) => {
      if (sec.title.toLowerCase().includes(q)) return true;
      if (sec.highlight?.toLowerCase().includes(q)) return true;
      if (sec.footerSanction?.toLowerCase().includes(q)) return true;

      return sec.points.some(
        (p) =>
          p.title?.toLowerCase().includes(q) ||
          p.body.toLowerCase().includes(q) ||
          p.sanction?.toLowerCase().includes(q) ||
          p.subPoints?.some((sp) => sp.toLowerCase().includes(q))
      );
    });
  }, [search]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <AppHeader
        activeTab="rules"
        subtitle="Peraturan resmi keluarga Rockfeller di Kota Jawara Royale"
      />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        {/* Top Banner + Search */}
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:border-indigo-900/60 dark:bg-indigo-950/60 dark:text-indigo-300">
                <Radio className="h-3.5 w-3.5" />
                Radio: 69.9
              </div>
              <h2 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                Rules Keluarga Rockfeller
              </h2>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari aturan, payout, kunci, sanksi..."
                className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-9 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none sm:min-h-0 sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Hapus pencarian"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Quick Jump Pills */}
          <div className="mt-4 flex flex-nowrap gap-1.5 overflow-x-auto border-t border-slate-100 pt-4 pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0 dark:border-slate-800">
            {RULE_SECTIONS.map((sec) => (
              <a
                key={sec.number}
                href={`#rule-${sec.number}`}
                className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 sm:py-1 sm:text-[11px] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/50 dark:hover:text-indigo-300"
              >
                {sec.number}. {sec.title}
              </a>
            ))}
          </div>
        </section>

        {/* Rule Sections */}
        <div className="mt-6 space-y-4">
          {filteredSections.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              Tidak ada aturan yang cocok dengan pencarian &ldquo;{search}&rdquo;.
            </div>
          ) : (
            filteredSections.map((section) => (
              <section
                key={section.number}
                id={`rule-${section.number}`}
                className="scroll-mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 font-mono text-xs font-bold text-white">
                    {section.number}
                  </span>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {section.title}
                  </h3>
                </div>

                {section.highlight && (
                  <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                    {section.highlight}
                  </p>
                )}

                {section.points.length > 0 && (
                  <ul className="mt-4 space-y-3">
                    {section.points.map((point, idx) => (
                      <li
                        key={idx}
                        className="rounded-xl border border-slate-100 bg-slate-50/60 p-3.5 text-sm leading-relaxed dark:border-slate-800/80 dark:bg-slate-950/50"
                      >
                        <p className="text-slate-700 dark:text-slate-300">
                          {point.title && (
                            <strong className="font-semibold text-slate-900 dark:text-white">
                              {point.title}:{" "}
                            </strong>
                          )}
                          {point.body}
                        </p>

                        {point.subPoints && point.subPoints.length > 0 && (
                          <ul className="mt-2 space-y-1 border-l-2 border-indigo-200 pl-3 text-xs text-slate-600 dark:border-indigo-800 dark:text-slate-400">
                            {point.subPoints.map((sub, sIdx) => (
                              <li key={sIdx}>{sub}</li>
                            ))}
                          </ul>
                        )}

                        {point.sanction && (
                          <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                            <span>Sanksi: {point.sanction}</span>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {section.footerSanction && (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span>Sanksi: {section.footerSanction}</span>
                  </div>
                )}
              </section>
            ))
          )}
        </div>

        {/* Penutup */}
        <section className="mt-8 rounded-3xl border border-indigo-200 bg-indigo-950 p-6 text-white shadow-sm sm:p-8 dark:border-indigo-900">
          <span className="text-xs font-semibold tracking-wider text-amber-300 uppercase">
            Penutup
          </span>
          <p className="mt-2 text-sm leading-relaxed text-slate-200">
            Keluarga Rockfeller dibangun atas dasar kerja sama, kepercayaan,
            tanggung jawab, dan solidaritas. Setiap anggota diharapkan tidak hanya
            menjadi bagian dari nama Rockfeller, tetapi juga ikut berkontribusi
            dalam menjaga, membangun, dan mengembangkan keluarga.
          </p>
          <p className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm font-bold tracking-wide text-amber-200">
            INGAT: KOMPAK, SALING MENGHARGAI, SALING MELINDUNGI, DAN BERTANGGUNG
            JAWAB.
          </p>
          <p className="mt-3 text-xs text-slate-300 italic">
            Pelanggaran terhadap peraturan akan ditindak sesuai tingkat kesalahan
            dan keputusan pengurus inti.
          </p>
        </section>
      </main>
    </div>
  );
}
