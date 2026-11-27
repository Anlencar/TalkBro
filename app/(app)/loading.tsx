import { ListSkeleton, Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="flex min-w-0 flex-1">
      <div className="hidden w-60 shrink-0 flex-col bg-surface md:flex">
        <div className="border-b border-line p-3.5">
          <Skeleton className="h-5 w-2/3" />
        </div>
        <ListSkeleton rows={7} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="h-12 border-b border-line p-3.5">
          <Skeleton className="h-5 w-40" />
        </div>
        <ListSkeleton rows={8} />
      </div>
    </div>
  );
}
