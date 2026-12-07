from ipaddress import ip_address
from pathlib import Path
from tempfile import NamedTemporaryFile
from fail2ban.server.action import ActionBase


class GarageAction(ActionBase):
    """Publish expiring bans for Garage to enforce at the HTTP boundary."""

    def start(self):
        pass

    def stop(self):
        pass

    def ban(self, aInfo):
        path = self._path(aInfo)
        expires = float(aInfo["time"]) + int(aInfo["bantime"])
        # Rename so Garage never reads a partially written timestamp.
        with NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as marker:
            temporary = Path(marker.name)
            try:
                # The jail supplies matched log lines for automatic bans only.
                source = "auth" if aInfo["matches"] else "manual"
                marker.write(f"{expires} {source}")
                marker.flush()
                temporary.chmod(0o644)
                temporary.replace(path)
            finally:
                temporary.unlink(missing_ok=True)

    def unban(self, aInfo):
        self._path(aInfo).unlink(missing_ok=True)

    @staticmethod
    def _path(aInfo):
        return Path("/fail2ban/bans") / ip_address(str(aInfo["ip"])).compressed


Action = GarageAction
