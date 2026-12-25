import os
from .server import create

create(int(os.environ.get("HUB_PORT", "7575"))).serve_forever()
