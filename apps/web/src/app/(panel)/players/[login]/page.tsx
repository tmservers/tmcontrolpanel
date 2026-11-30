import PlayerProfileView from "@/components/players/player-profile";

// Page params arrive URL encoded; a malformed escape is passed on as typed
function decodeLogin(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default async function PlayerProfilePage({
  params,
}: {
  params: Promise<{ login: string }>;
}) {
  const { login } = await params;

  return (
    <div className="p-4 lg:p-6">
      <PlayerProfileView login={decodeLogin(login)} />
    </div>
  );
}
