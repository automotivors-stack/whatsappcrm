#!/usr/bin/env python3
# Backup diário do banco de produção (Turso) para a VPS, aprovado pelo consultor em 30/11/2026.
# Baixa todas as tabelas pela API HTTP do Turso (protocolo Hrana, /v2/pipeline) com um token SOMENTE LEITURA e grava um
# arquivo SQLite compactado em /root/backups/banco-AAAA-MM-DD-HHMM.db.gz (guarda os 14 mais recentes). O computador do
# consultor já copia essa pasta (docs/deploy.md, 2.1). Só usa a biblioteca padrão do Python (nada para instalar).
#
# Configuração: /root/.turso-backup.env (chmod 600) com TURSO_URL=libsql://... e TURSO_TOKEN=... (token read-only).
# Uso: backup-banco.py [pasta_destino]. Nunca imprime dados: só nomes de tabela e contagens.

import base64
import datetime
import glob
import gzip
import json
import os
import shutil
import sqlite3
import sys
import tempfile
import urllib.error
import urllib.request

CONFIG = os.environ.get("BACKUP_BANCO_CONFIG", "/root/.turso-backup.env")
DESTINO = sys.argv[1] if len(sys.argv) > 1 else "/root/backups"
MANTER = 14
PAGINA = 500


def ler_config():
    cfg = {}
    with open(CONFIG, encoding="utf-8") as f:
        for linha in f:
            linha = linha.strip()
            if linha and not linha.startswith("#") and "=" in linha:
                chave, valor = linha.split("=", 1)
                cfg[chave.strip()] = valor.strip().strip('"').strip("'")
    url = cfg.get("TURSO_URL", "")
    token = cfg.get("TURSO_TOKEN", "")
    if not url or not token:
        sys.exit("faltam TURSO_URL e TURSO_TOKEN em " + CONFIG)
    if url.startswith("libsql://"):
        url = "https://" + url[len("libsql://"):]
    return url.rstrip("/"), token


URL, TOKEN = ler_config()


def consulta(sql):
    corpo = {"requests": [{"type": "execute", "stmt": {"sql": sql}}, {"type": "close"}]}
    pedido = urllib.request.Request(
        URL + "/v2/pipeline",
        data=json.dumps(corpo).encode(),
        headers={"Authorization": "Bearer " + TOKEN, "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(pedido, timeout=60) as r:
            dados = json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit(f"o Turso recusou o acesso (HTTP {e.code}): confira TURSO_URL e TURSO_TOKEN em {CONFIG}")
    except urllib.error.URLError as e:
        sys.exit(f"sem conexão com o Turso: {e.reason}")
    res = dados["results"][0]
    if res.get("type") != "ok":
        # A mensagem do Turso não traz dados de clientes, só o erro.
        sys.exit("erro do Turso: " + json.dumps(res.get("error"))[:300])
    return res["response"]["result"]


def valor(v):
    tipo = v.get("type")
    if tipo == "null":
        return None
    if tipo == "integer":
        return int(v["value"])
    if tipo == "float":
        return float(v["value"])
    if tipo == "blob":
        return base64.b64decode(v.get("base64", ""))
    return v.get("value")


def aspas(nome):
    return '"' + nome.replace('"', '""') + '"'


def main():
    os.makedirs(DESTINO, exist_ok=True)
    agora = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d-%H%M")
    final = os.path.join(DESTINO, f"banco-{agora}.db.gz")

    tabelas = consulta(
        "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND sql IS NOT NULL "
        "AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'libsql_%' AND name NOT LIKE '_litestream%' ORDER BY name"
    )["rows"]
    indices = consulta(
        "SELECT sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL AND name NOT LIKE 'sqlite_%'"
    )["rows"]

    pasta_tmp = tempfile.mkdtemp(prefix="backup-banco-")
    try:
        caminho = os.path.join(pasta_tmp, "banco.db")
        db = sqlite3.connect(caminho)
        resumo = []
        for linha in tabelas:
            nome, sql = valor(linha[0]), valor(linha[1])
            db.execute(sql)
            total = 0
            while True:
                r = consulta(f"SELECT * FROM {aspas(nome)} ORDER BY rowid LIMIT {PAGINA} OFFSET {total}")
                linhas = [[valor(c) for c in l] for l in r["rows"]]
                if linhas:
                    marcas = ", ".join("?" * len(r["cols"]))
                    db.executemany(f"INSERT INTO {aspas(nome)} VALUES ({marcas})", linhas)
                total += len(linhas)
                if len(linhas) < PAGINA:
                    break
            resumo.append(f"{nome}={total}")
        for linha in indices:
            db.execute(valor(linha[0]))
        # Contadores de AUTOINCREMENT, para um banco restaurado não repetir ids.
        try:
            seq = consulta("SELECT name, seq FROM sqlite_sequence")["rows"]
            for nome, n in ([valor(c) for c in l] for l in seq):
                db.execute("UPDATE sqlite_sequence SET seq = ? WHERE name = ?", (n, nome))
                if db.execute("SELECT changes()").fetchone()[0] == 0:
                    db.execute("INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)", (nome, n))
        except SystemExit:
            pass  # banco sem AUTOINCREMENT
        db.commit()
        if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            sys.exit("cópia com erro de integridade; nada foi gravado")
        db.close()

        parcial = final + ".parcial"
        with open(caminho, "rb") as origem, gzip.open(parcial, "wb") as destino:
            shutil.copyfileobj(origem, destino)
        os.chmod(parcial, 0o600)
        os.replace(parcial, final)
    finally:
        shutil.rmtree(pasta_tmp, ignore_errors=True)

    antigos = sorted(glob.glob(os.path.join(DESTINO, "banco-*.db.gz")))[:-MANTER]
    for arquivo in antigos:
        os.remove(arquivo)
    tamanho = os.path.getsize(final) // 1024
    print(f"{datetime.datetime.now():%F %T} backup do banco ok: {final} ({tamanho} KB) · " + " ".join(resumo))


if __name__ == "__main__":
    main()
