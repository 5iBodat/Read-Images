import type { Metadata } from "next";
import RulesView from "@/components/RulesView";

export const metadata: Metadata = {
  title: "Rules Keluarga — Rockfeller Deposit",
  description:
    "Peraturan resmi Keluarga Rockfeller (Radio 69.9): etika, setoran wajib, payout Sabtu, sistem kunci rumah, dan aturan IC/OOC.",
};

export default function RulesPage() {
  return <RulesView />;
}
