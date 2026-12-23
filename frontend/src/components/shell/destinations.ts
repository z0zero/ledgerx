import { FlaskConical, House, Layers, Settings, WalletMinimal, type LucideIcon } from "lucide-react";

interface Destination {
  to: string;
  label: string;
  icon: LucideIcon;
}

export const destinations: Destination[] = [
  { to: "/", label: "Overview", icon: House },
  { to: "/wallets", label: "Wallets", icon: WalletMinimal },
  { to: "/playground", label: "Playground", icon: FlaskConical },
  { to: "/ledger", label: "Ledger", icon: Layers },
  { to: "/system", label: "System", icon: Settings },
];

export const API_DOCS_URL = "/swagger-ui/index.html";
