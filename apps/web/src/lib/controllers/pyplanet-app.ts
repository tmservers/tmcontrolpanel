// A small PyPlanet app that changes admin levels while PyPlanet runs. PyPlanet keeps players in
// memory, so a change in only its database would be overwritten later.

export const PYPLANET_APP = "apps.tmcp_admins";

const SOCKET = "/tmp/tmcp-admins.sock";

// Only reachable from inside the container. It does the same as PyPlanet's own //level command.
export const PYPLANET_APP_SOURCE = `"""
Lets TMControlPanel change admin levels without restarting PyPlanet.
Managed by TMControlPanel; changes to this file get overwritten.
"""
import asyncio
import json
import logging
import os

from pyplanet.apps.config import AppConfig
from pyplanet.apps.core.maniaplanet.models import Player

logger = logging.getLogger(__name__)
SOCKET = "${SOCKET}"


class TmcpAdmins(AppConfig):
    app_dependencies = ["core.maniaplanet"]
    server = None

    async def on_start(self):
        try:
            # A restarted container still has the old socket
            if os.path.exists(SOCKET):
                os.remove(SOCKET)
            self.lock = asyncio.Lock()
            self.server = await asyncio.start_unix_server(self.handle, SOCKET)
            os.chmod(SOCKET, 0o600)
        except Exception:
            logger.exception("Admin changes from TMControlPanel need a restart")

    async def on_stop(self):
        if self.server:
            self.server.close()

    async def handle(self, reader, writer):
        try:
            line = await asyncio.wait_for(reader.readline(), 10)
            # The panel also connects without a request, to see whether the app runs
            if line:
                try:
                    async with self.lock:
                        await self.apply(json.loads(line.decode()))
                    answer = {"ok": True}
                except Exception:
                    logger.exception("Could not change the admins")
                    answer = {"ok": False}
                writer.write(json.dumps(answer).encode() + b"\\n")
                await writer.drain()
        except Exception:
            logger.exception("Lost the connection with TMControlPanel")
        finally:
            writer.close()

    async def apply(self, levels):
        rows = await Player.execute(Player.select(Player.login).where(Player.level > 0))
        current = {row.login for row in rows}
        current.update(login for login, player in Player.CACHE.items() if player.level > 0)
        for login in sorted(current | set(levels)):
            level = int(levels.get(login, 0))
            player = await Player.get_by_login(login, default=None)
            if player is None:
                await Player.create(login=login, nickname=login, level=level)
            elif player.level != level:
                old, player.level = player.level, level
                try:
                    await player.save()
                except Exception:
                    player.level = old
                    raise
`;

// Runs in the PyPlanet container; without input it only checks that the app answers
export const PYPLANET_APP_CLIENT = `
import json, socket, sys
request = sys.stdin.read().strip()
client = socket.socket(socket.AF_UNIX)
client.settimeout(30)
try:
    client.connect("${SOCKET}")
    if request:
        client.sendall(request.encode() + b"\\n")
        if not json.loads(client.makefile().readline() or "{}").get("ok"):
            raise ValueError
except Exception:
    if request:
        print("PyPlanet didn't confirm the change. Reload the page to see the current admins and try again.")
    sys.exit(1)`;

// Adds the app to settings/apps.py, unless it is already listed there, turned off included
export const PYPLANET_APP_INSTALL = `
def install_app(code):
    import io, re
    root, listing = "/app/server", "/app/server/settings/apps.py"
    # Outside a volume the app would be gone after an update, and PyPlanet wouldn't start
    if not os.path.ismount(root) or os.path.ismount(os.path.dirname(listing)) or os.path.ismount(listing):
        return
    def load(source):
        scope = {}
        exec(compile(source, listing, "exec"), scope)
        return list(scope["APPS"]["default"])
    with io.open(listing, encoding="utf-8") as f:
        source = f.read()
    folder = os.path.join(root, "apps", "tmcp_admins")
    os.makedirs(folder, exist_ok=True)
    def write(path, text):
        with io.open(path + ".tmp", "w", encoding="utf-8") as f:
            f.write(text)
        os.chmod(path + ".tmp", 0o644)
        os.rename(path + ".tmp", path)
    write(os.path.join(folder, "__init__.py"), code)
    for path in (folder, os.path.dirname(folder)):
        os.chmod(path, 0o755)
    if re.search(r"""['"]apps\\.tmcp_admins['"]""", source):
        return
    result = re.sub(r"""(?m)^([ \\t]*)(?=['"][\\w.]+['"][ \\t]*,)""", r"\\1'apps.tmcp_admins',  # Admin changes from TMControlPanel without a restart\\n\\1", source, count=1)
    if load(result) == ["apps.tmcp_admins"] + load(source):
        write(listing, result)
`;
