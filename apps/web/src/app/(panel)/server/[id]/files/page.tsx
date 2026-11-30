import Browser from "@/components/filemanager/browser";
import { PageHeader } from "@/components/shell/page-header";
import { getRoute } from "@/services/filemanager";

export default async function ServerFilesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ path: string }>;
}) {
  const { id } = await params;
  const { path } = await searchParams;

  const { data, error } = await getRoute(id, path || "/UserData");

  if (error) {
    return (
      <div className="flex items-center justify-center w-full h-full">
        <h1 className="text-2xl font-bold">Failed to get files.</h1>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-6">
      <PageHeader
        title="Files"
        description="Browse, upload and edit the dedicated server's files."
      />
      {/* The browser fills the rest of the page so the whole area is a drop zone */}
      <div className="min-h-0 flex-1">
        <Browser data={data} serverId={id} path={path || "/UserData"} />
      </div>
    </div>
  );
}
