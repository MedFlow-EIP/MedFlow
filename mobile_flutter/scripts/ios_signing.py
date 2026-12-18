#!/usr/bin/env python3
"""Signature iOS pour TestFlight, sans Mac.

Avec une clé API App Store Connect (rôle Admin), ce script :
  1. déclare l'identifiant com.wavitooo.medflowlearning chez Apple, avec les notifications push
     et « Se connecter avec Apple » ;
  2. crée un certificat « Apple Distribution » (la clé privée est générée ici et n'est jamais envoyée) ;
  3. crée le profil App Store qui va avec ;
  4. range le tout dans ~/.medflow-ios (hors du dépôt) et, avec --set-secrets, remplit les
     secrets GitHub du workflow « iOS TestFlight » (.github/workflows/ios-testflight.yml).

Relancé, il garde le certificat déjà créé (Apple en limite le nombre) et refait le profil :
c'est ce qu'il faut faire quand le profil expire (1 an) ou qu'une capacité change.

    python3 mobile_flutter/scripts/ios_signing.py \\
        --key-id ABC123DEFG --issuer-id 69a6de7e-xxxx-xxxx-xxxx-xxxxxxxxxxxx \\
        --p8 /mnt/c/Users/<toi>/Downloads/AuthKey_ABC123DEFG.p8 \\
        --env-json mobile_flutter/env.json --set-secrets

Besoins : python3, openssl et, pour --set-secrets, gh connecté au dépôt.
"""
import argparse
import base64
import json
import os
import plistlib
import re
import secrets
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

BUNDLE_ID = "com.wavitooo.medflowlearning"
APP_NAME = "MedFlow"
PROFILE_NAME = "MedFlow App Store CI"
API = "https://api.appstoreconnect.apple.com/v1"
STATE = Path.home() / ".medflow-ios"
REPO_ROOT = Path(__file__).resolve().parents[2]


class ApiError(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(f"HTTP {status} : {detail}")
        self.status = status


def die(message: str) -> None:
    print(f"\n✗ {message}", file=sys.stderr)
    sys.exit(1)


def run(cmd: list, data: bytes | None = None, env: dict | None = None) -> bytes:
    res = subprocess.run([str(c) for c in cmd], input=data, capture_output=True, env=env)
    if res.returncode != 0:
        die(f"{cmd[0]} a échoué : {res.stderr.decode(errors='replace').strip()}")
    return res.stdout


# ------------------------------------------------------------------ jeton API (JWT ES256)


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _der_len(buf: bytes, i: int) -> tuple[int, int]:
    n = buf[i]
    i += 1
    if n & 0x80:
        k = n & 0x7F
        n = int.from_bytes(buf[i : i + k], "big")
        i += k
    return n, i


def der_to_raw(sig: bytes) -> bytes:
    """Signature ECDSA au format DER (openssl) → r||s sur 64 octets (format JWT)."""
    if sig[0] != 0x30:
        die("signature ECDSA inattendue : le .p8 est-il bien une clé App Store Connect ?")
    _, i = _der_len(sig, 1)
    raw = b""
    for _ in range(2):
        n, i = _der_len(sig, i + 1)
        raw += int.from_bytes(sig[i : i + n], "big").to_bytes(32, "big")
        i += n
    return raw


def make_token(key_id: str, issuer_id: str, p8: Path) -> str:
    now = int(time.time())
    header = b64url(json.dumps({"alg": "ES256", "kid": key_id, "typ": "JWT"}).encode())
    payload = b64url(
        json.dumps({"iss": issuer_id, "iat": now, "exp": now + 15 * 60, "aud": "appstoreconnect-v1"}).encode()
    )
    der = run(["openssl", "dgst", "-sha256", "-sign", p8], data=f"{header}.{payload}".encode())
    return f"{header}.{payload}.{b64url(der_to_raw(der))}"


class Api:
    def __init__(self, token: str):
        self.token = token

    def call(self, method: str, path: str, body: dict | None = None, allow_404: bool = False):
        req = urllib.request.Request(
            API + path,
            data=json.dumps(body).encode() if body is not None else None,
            method=method,
            headers={"Authorization": f"Bearer {self.token}", "Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                raw = resp.read()
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            if allow_404 and e.code == 404:
                return None
            detail = e.read().decode(errors="replace")
            try:
                errors = json.loads(detail).get("errors", [])
                detail = " / ".join(f"{x.get('title')} — {x.get('detail')}" for x in errors) or detail
            except ValueError:
                pass
            raise ApiError(e.code, detail) from None


# ------------------------------------------------------------------ Apple : identifiant, app, certificat, profil


def ensure_bundle_id(api: Api) -> str:
    res = api.call("GET", "/bundleIds?" + urlencode({"filter[identifier]": BUNDLE_ID, "limit": 200}))
    found = [b for b in res["data"] if b["attributes"]["identifier"] == BUNDLE_ID]
    if found:
        bundle = found[0]
        print(f"✓ Identifiant {BUNDLE_ID} déjà déclaré")
    else:
        bundle = api.call(
            "POST",
            "/bundleIds",
            {"data": {"type": "bundleIds", "attributes": {"identifier": BUNDLE_ID, "name": APP_NAME, "platform": "IOS"}}},
        )["data"]
        print(f"✓ Identifiant {BUNDLE_ID} déclaré")

    caps = api.call("GET", f"/bundleIds/{bundle['id']}/bundleIdCapabilities")["data"]
    have = {c["attributes"]["capabilityType"] for c in caps}
    # Les capacités doivent correspondre à ios/Runner/Runner.entitlements.
    wanted = {
        "PUSH_NOTIFICATIONS": ("Notifications push", None),
        "APPLE_ID_AUTH": (
            "Se connecter avec Apple",
            [{"key": "APPLE_ID_AUTH_APP_CONSENT", "options": [{"key": "PRIMARY_APP_CONSENT"}]}],
        ),
    }
    for cap, (label, settings) in wanted.items():
        if cap in have:
            print(f"✓ {label} : déjà activé")
            continue
        attributes = {"capabilityType": cap}
        if settings:
            attributes["settings"] = settings
        api.call(
            "POST",
            "/bundleIdCapabilities",
            {
                "data": {
                    "type": "bundleIdCapabilities",
                    "attributes": attributes,
                    "relationships": {"bundleId": {"data": {"type": "bundleIds", "id": bundle["id"]}}},
                }
            },
        )
        print(f"✓ {label} : activé")
    return bundle["id"]


def find_app(api: Api) -> dict | None:
    res = api.call("GET", "/apps?" + urlencode({"filter[bundleId]": BUNDLE_ID}))
    apps = [a for a in res["data"] if a["attributes"]["bundleId"] == BUNDLE_ID]
    return apps[0] if apps else None


def _not_expired(cert: dict) -> bool:
    exp = cert["data"]["attributes"].get("expirationDate")
    if not exp:
        return True
    return datetime.fromisoformat(exp.replace("Z", "+00:00")) > datetime.now(timezone.utc)


def ensure_certificate(api: Api) -> str:
    key, cer, meta = STATE / "distribution.key", STATE / "distribution.cer", STATE / "certificate.json"
    if key.exists() and cer.exists() and meta.exists():
        cert_id = json.loads(meta.read_text())["id"]
        existing = api.call("GET", f"/certificates/{cert_id}", allow_404=True)
        if existing and _not_expired(existing):
            print(f"✓ Certificat Apple Distribution réutilisé ({cert_id})")
            return cert_id
        print("• L'ancien certificat a été révoqué ou a expiré : création d'un nouveau")

    csr = STATE / "distribution.csr"
    run(["openssl", "req", "-new", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", csr,
         "-subj", "/CN=MedFlow CI/O=MedFlow/C=FR"])
    key.chmod(0o600)
    try:
        res = api.call(
            "POST",
            "/certificates",
            {"data": {"type": "certificates",
                      "attributes": {"certificateType": "DISTRIBUTION", "csrContent": csr.read_text()}}},
        )
    except ApiError as e:
        if e.status == 409:
            die(
                "Apple refuse un nouveau certificat de distribution (nombre maximal atteint).\n"
                "  developer.apple.com → Certificates, IDs & Profiles → Certificates : révoque un ancien\n"
                f"  certificat « Apple Distribution » inutilisé, puis relance le script.\n  ({e})"
            )
        raise
    cer.write_bytes(base64.b64decode(res["data"]["attributes"]["certificateContent"]))
    meta.write_text(json.dumps({"id": res["data"]["id"], "created": datetime.now(timezone.utc).isoformat()}))
    print(f"✓ Certificat Apple Distribution créé ({res['data']['id']})")
    return res["data"]["id"]


def make_profile(api: Api, bundle_pk: str, cert_id: str) -> dict:
    res = api.call("GET", "/profiles?" + urlencode({"filter[name]": PROFILE_NAME, "limit": 200}))
    for old in res["data"]:
        if old["attributes"]["name"] == PROFILE_NAME:
            api.call("DELETE", f"/profiles/{old['id']}")
    res = api.call(
        "POST",
        "/profiles",
        {
            "data": {
                "type": "profiles",
                "attributes": {"name": PROFILE_NAME, "profileType": "IOS_APP_STORE"},
                "relationships": {
                    "bundleId": {"data": {"type": "bundleIds", "id": bundle_pk}},
                    "certificates": {"data": [{"type": "certificates", "id": cert_id}]},
                },
            }
        },
    )
    path = STATE / "MedFlow_AppStore.mobileprovision"
    path.write_bytes(base64.b64decode(res["data"]["attributes"]["profileContent"]))
    info = plistlib.loads(run(["openssl", "smime", "-inform", "der", "-verify", "-noverify", "-in", path]))
    ent = info.get("Entitlements", {})
    aps = ent.get("aps-environment")
    apple = "oui" if "com.apple.developer.applesignin" in ent else "non"
    print(f"✓ Profil « {PROFILE_NAME} » créé (expire le {info['ExpirationDate']:%d/%m/%Y}, push : {aps}, "
          f"connexion Apple : {apple})")
    return info


def make_p12() -> tuple[Path, str]:
    """Certificat + clé privée (+ autorité intermédiaire d'Apple) dans un .p12 que macOS sait importer."""
    cer, key = STATE / "distribution.cer", STATE / "distribution.key"
    pem, p12 = STATE / "distribution.pem", STATE / "distribution.p12"
    run(["openssl", "x509", "-inform", "DER", "-in", cer, "-out", pem])

    chain = []
    text = run(["openssl", "x509", "-in", pem, "-noout", "-text"]).decode()
    issuer_url = re.search(r"CA Issuers - URI:(\S+)", text)
    if issuer_url:
        try:
            with urllib.request.urlopen(issuer_url.group(1), timeout=30) as resp:
                issuer_der = resp.read()
            issuer_pem = STATE / "apple_wwdr.pem"
            issuer_pem.write_bytes(run(["openssl", "x509", "-inform", "DER"], data=issuer_der))
            chain = ["-certfile", issuer_pem]
        except OSError:
            print("• Autorité intermédiaire d'Apple non téléchargée : le Mac de GitHub l'a déjà en principe")

    password = secrets.token_urlsafe(24)
    # 3DES/SHA1 : le format que « security import » de macOS lit sans faute (pas le défaut d'OpenSSL 3).
    run(
        ["openssl", "pkcs12", "-export", "-inkey", key, "-in", pem, *chain, "-out", p12,
         "-name", "MedFlow Apple Distribution", "-passout", "env:MEDFLOW_P12_PASSWORD",
         "-keypbe", "PBE-SHA1-3DES", "-certpbe", "PBE-SHA1-3DES", "-macalg", "sha1"],
        env={**os.environ, "MEDFLOW_P12_PASSWORD": password},
    )
    p12.chmod(0o600)
    return p12, password


# ------------------------------------------------------------------ GitHub


def read_env_json(path: Path) -> str:
    try:
        env = json.loads(path.read_text())
    except (OSError, ValueError) as e:
        die(f"{path} illisible : {e}")
    empty = [k for k in ("FIREBASE_API_KEY", "FIREBASE_APP_ID", "FIREBASE_PROJECT_ID") if not env.get(k)]
    if empty:
        die(
            f"{path} : {', '.join(empty)} vide(s). Il faut les valeurs de l'app iOS déclarée dans Firebase\n"
            "  (GoogleService-Info.plist : API_KEY → FIREBASE_API_KEY, GOOGLE_APP_ID → FIREBASE_APP_ID)."
        )
    if not str(env.get("API_URL", "")).startswith("https://"):
        die(f"{path} : API_URL doit être l'adresse HTTPS du serveur (iOS refuse le HTTP).")
    return path.read_text()


def set_secrets(values: dict, variables: dict) -> None:
    for name, value in values.items():
        res = subprocess.run(["gh", "secret", "set", name], input=value.encode(), cwd=REPO_ROOT, capture_output=True)
        if res.returncode != 0:
            die(f"gh secret set {name} : {res.stderr.decode(errors='replace').strip()}")
        print(f"✓ Secret GitHub {name}")
    for name, value in variables.items():
        res = subprocess.run(["gh", "variable", "set", name, "--body", value], cwd=REPO_ROOT, capture_output=True)
        if res.returncode != 0:
            die(f"gh variable set {name} : {res.stderr.decode(errors='replace').strip()}")
        print(f"✓ Variable GitHub {name} = {value}")


# ------------------------------------------------------------------


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--key-id", required=True, help="Key ID de la clé API App Store Connect")
    parser.add_argument("--issuer-id", required=True, help="Issuer ID (en haut de la page des clés API)")
    parser.add_argument("--p8", required=True, type=Path, help="fichier AuthKey_<KEY_ID>.p8")
    parser.add_argument("--env-json", type=Path, help="mobile_flutter/env.json, pour le secret FLUTTER_ENV_JSON")
    parser.add_argument("--set-secrets", action="store_true", help="remplit les secrets GitHub avec gh")
    args = parser.parse_args()

    if not args.p8.is_file():
        die(f"{args.p8} introuvable")
    env_json = read_env_json(args.env_json) if args.env_json else None

    STATE.mkdir(mode=0o700, exist_ok=True)
    STATE.chmod(0o700)
    api = Api(make_token(args.key_id, args.issuer_id, args.p8))

    try:
        bundle_pk = ensure_bundle_id(api)
    except ApiError as e:
        if e.status in (401, 403):
            die(
                "Apple refuse la clé. Vérifie que c'est une clé API App Store Connect (Users and Access →\n"
                "  Integrations → App Store Connect API, rôle Admin), pas la clé APNs, et l'Issuer ID.\n"
                f"  ({e})"
            )
        raise

    app = find_app(api)
    cert_id = ensure_certificate(api)
    profile = make_profile(api, bundle_pk, cert_id)
    p12, password = make_p12()
    team_id = profile["TeamIdentifier"][0]

    values = {
        "IOS_DIST_CERT_P12": base64.b64encode(p12.read_bytes()).decode(),
        "IOS_DIST_CERT_PASSWORD": password,
        "IOS_PROVISIONING_PROFILE": base64.b64encode((STATE / "MedFlow_AppStore.mobileprovision").read_bytes()).decode(),
        "APP_STORE_CONNECT_KEY_ID": args.key_id,
        "APP_STORE_CONNECT_ISSUER_ID": args.issuer_id,
        "APP_STORE_CONNECT_PRIVATE_KEY": args.p8.read_text(),
    }
    if env_json:
        values["FLUTTER_ENV_JSON"] = env_json
    variables = {"IOS_APP_STORE_ID": app["id"]} if app else {}

    print(f"\nTeam ID : {team_id}    fichiers : {STATE}")
    if args.set_secrets:
        set_secrets(values, variables)
    else:
        (STATE / "p12_password.txt").write_text(password)
        (STATE / "p12_password.txt").chmod(0o600)
        print("Secrets à créer sur GitHub (relance avec --set-secrets pour le faire automatiquement) :")
        for name in values:
            print(f"  {name}")

    if app:
        print(f"\n✓ App « {app['attributes']['name']} » trouvée dans App Store Connect (Apple ID {app['id']})")
    else:
        print(
            "\n! Pas encore d'app dans App Store Connect pour ce bundle : appstoreconnect.apple.com → Apps → « + »\n"
            f"  → Nouvelle app, iOS, identifiant de lot {BUNDLE_ID}, SKU au choix. Sans elle, l'envoi\n"
            "  sur TestFlight échoue. Relance ensuite le script pour enregistrer son Apple ID."
        )


if __name__ == "__main__":
    main()
