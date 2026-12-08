from collections.abc import Iterable

from fastapi import WebSocket, WebSocketDisconnect

from app.modules.auth.models import UserRole


class ConnectionManager:
    def __init__(self) -> None:
        self._user_sockets: dict[int, set[WebSocket]] = {}
        self._socket_meta: dict[WebSocket, tuple[int, str]] = {}

    def register(self, websocket: WebSocket, user_id: int, role: str) -> None:
        self._user_sockets.setdefault(user_id, set()).add(websocket)
        self._socket_meta[websocket] = (user_id, role)

    async def connect(self, websocket: WebSocket, user_id: int, role: str) -> None:
        await websocket.accept()
        self.register(websocket, user_id, role)

    def disconnect(self, websocket: WebSocket) -> None:
        meta = self._socket_meta.pop(websocket, None)
        if meta is None:
            return
        user_id, _ = meta
        sockets = self._user_sockets.get(user_id)
        if sockets is None:
            return
        sockets.discard(websocket)
        if not sockets:
            self._user_sockets.pop(user_id, None)

    async def send_to_user(self, user_id: int, data: dict) -> None:
        for ws in list(self._user_sockets.get(user_id, ())):
            try:
                await ws.send_json(data)
            except (WebSocketDisconnect, RuntimeError, OSError):
                self.disconnect(ws)

    async def broadcast_to_roles(self, roles: Iterable[str | UserRole], data: dict) -> None:
        target_roles = {r.value if isinstance(r, UserRole) else str(r) for r in roles}
        for ws, (_, role) in list(self._socket_meta.items()):
            if role not in target_roles:
                continue
            try:
                await ws.send_json(data)
            except (WebSocketDisconnect, RuntimeError, OSError):
                self.disconnect(ws)


manager = ConnectionManager()
