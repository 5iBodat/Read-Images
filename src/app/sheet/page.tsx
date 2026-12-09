import type { Metadata } from "next";
import SheetViewer from "@/components/SheetViewer";

export const metadata: Metadata = {
  title: "Gudang — Rockfeller Family",
  description:
    "Lihat dan filter data Gudang (Stok Bahan, Komisi, Penjualan, dan Target Supply) Rockfeller Family.",
};

export default function SheetPage() {
  return <SheetViewer />;
}
