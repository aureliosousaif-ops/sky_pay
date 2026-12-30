"""Certificado da autoridade (CA) para conexão TLS com MySQL externo.

Variáveis de ambiente na Cube são de uma linha só, então o PEM pode vir com "\\n" literais
ou em base64. Sem PEM, usa o pacote de CAs públicas do certifi (serve para TiDB e similares).
"""

import base64
import binascii
import hashlib
import tempfile
from pathlib import Path


def ca_file(pem: str) -> str:
    pem = (pem or "").strip()
    if not pem:
        import certifi

        return certifi.where()
    if "BEGIN CERTIFICATE" not in pem:
        try:
            pem = base64.b64decode(pem).decode()
        except (binascii.Error, UnicodeDecodeError) as exc:
            raise ValueError("DB_SSL_CA_PEM inválido: use o PEM com \\n ou em base64.") from exc
    pem = pem.replace("\\n", "\n")
    path = Path(tempfile.gettempdir()) / f"db-ca-{hashlib.sha256(pem.encode()).hexdigest()[:12]}.pem"
    if not path.exists():
        path.write_text(pem, encoding="ascii")
    return str(path)
