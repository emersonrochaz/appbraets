import { Suspense } from "react";
import { PageSkeleton } from "@/components/shell/page-skeleton";

// As abas da Social ficam em cada tela, logo abaixo do cabeçalho.
export default function SocialLayout({ children }: LayoutProps<"/social">) {
  return <Suspense fallback={<PageSkeleton />}>{children}</Suspense>;
}
