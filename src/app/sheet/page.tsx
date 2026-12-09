import type { Metadata } from "next";
import SheetViewer from "@/components/SheetViewer";

export const metadata: Metadata = {
  title: "Gudang — Rockfeller Deposit",
  description:
    "Lihat dan filter data Gudang (Stok Bahan, Komisi, Penjualan, dan Target Supply) Rockfeller Deposit.",
};

export default function SheetPage() {
  return <SheetViewer />;
}
