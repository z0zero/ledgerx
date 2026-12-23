import { useState, type ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/sonner";
import { SessionProvider } from "@/features/auth/session-provider";
import { createQueryClient } from "@/lib/api/query-client";

interface ProvidersProps {
  /** Resolves when the start page is open. The router belongs to the caller, so the providers do not depend on it. */
  openStartPage: () => Promise<void>;
  children: ReactNode;
}

/** Everything the pages rely on, except for the router. */
export function Providers({ openStartPage, children }: ProvidersProps) {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider openStartPage={openStartPage}>{children}</SessionProvider>
      <Toaster />
    </QueryClientProvider>
  );
}
