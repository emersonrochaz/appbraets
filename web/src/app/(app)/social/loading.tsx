import { PageSkeleton } from "@/components/shell/page-skeleton";

// Aparece na hora em que a pessoa toca no módulo, enquanto os dados chegam do servidor.
export default function Loading() {
  return <PageSkeleton />;
}
